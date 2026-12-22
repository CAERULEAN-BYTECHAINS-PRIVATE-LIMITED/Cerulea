import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';

export interface SpawnedPrivateNode {
  id: string;
  name: string;
  role: 'authority';
  pid: number;
  rpcUrl: string;
  rpcPort: number;
  p2pPort: number;
  basePath: string;
  chain?: string;
  peerId?: string;
  isBootnode?: boolean;
  startedAt: string;
  status: 'running';
}

const VALIDATOR_NAMES = ['alice', 'bob', 'charlie', 'dave', 'eve', 'ferdie', 'one', 'two', 'three'];

const activeProcesses = new Map<string, ChildProcess[]>();

async function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close();
        reject(new Error('Could not allocate a free local TCP port.'));
        return;
      }
      const { port } = addr;
      server.close(() => resolve(port));
    });
  });
}

function toWslPath(winPath: string): string {
  const resolved = path.resolve(winPath);
  if (process.platform !== 'win32') return resolved;
  return `/mnt/${resolved[0].toLowerCase()}${resolved.slice(2).replace(/\\/g, '/')}`;
}

async function probeNodeRpc(rpcUrl: string): Promise<{ ok: boolean; chain?: string; peerId?: string }> {
  const call = async <T>(method: string): Promise<T> => {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: [] }),
      signal: AbortSignal.timeout(2_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { result?: T; error?: { message?: string } };
    if (body.error) throw new Error(body.error.message || 'RPC error');
    return body.result as T;
  };
  try {
    await call('system_health');
    const [chain, peerId] = await Promise.all([
      call<string>('system_chain').catch(() => undefined),
      call<string>('system_localPeerId').catch(() => undefined),
    ]);
    return { ok: true, chain, peerId };
  } catch {
    return { ok: false };
  }
}

function launchNodeProcess(nodeArgs: string[], repoRoot: string): ChildProcess {
  const binPath = process.env.CERULEA_NODE_BIN?.trim();
  if (binPath) {
    return spawn(binPath, nodeArgs, {
      stdio: ['ignore', 'ignore', 'pipe'],
      detached: false,
    });
  }
  if (process.platform === 'win32') {
    const posixRoot = toWslPath(repoRoot);
    const quote = (v: string) => `'${v.replace(/'/g, "'\\''")}'`;
    const release = `${posixRoot}/target/release/cerulea-node`;
    const debug = `${posixRoot}/target/debug/cerulea-node`;
    const script = `if [ -x ${quote(release)} ]; then exec ${quote(release)} ${nodeArgs.map(quote).join(' ')}; elif [ -x ${quote(debug)} ]; then exec ${quote(debug)} ${nodeArgs.map(quote).join(' ')}; else echo "cerulea-node binary not found in target/release or target/debug" >&2; exit 127; fi`;
    return spawn('wsl', ['-e', 'bash', '-lc', script], {
      stdio: ['ignore', 'ignore', 'pipe'],
      detached: false,
    });
  }
  const bin = path.join(repoRoot, 'target', 'release', 'cerulea-node');
  return spawn(bin, nodeArgs, {
    stdio: ['ignore', 'ignore', 'pipe'],
    detached: false,
  });
}

function registerChild(deploymentId: string, child: ChildProcess): void {
  const list = activeProcesses.get(deploymentId) ?? [];
  list.push(child);
  activeProcesses.set(deploymentId, list);
  child.on('exit', () => {
    const current = activeProcesses.get(deploymentId);
    if (!current) return;
    const next = current.filter((c) => c !== child);
    if (next.length === 0) activeProcesses.delete(deploymentId);
    else activeProcesses.set(deploymentId, next);
  });
}

async function waitForRpc(params: {
  child: ChildProcess;
  rpcUrl: string;
  timeoutMs: number;
  getExitCode: () => number | null;
  getStderr: () => string;
}): Promise<{ chain?: string; peerId?: string }> {
  const deadline = Date.now() + params.timeoutMs;
  while (Date.now() < deadline) {
    const exitCode = params.getExitCode();
    if (exitCode !== null) {
      const err = params.getStderr().trim();
      throw new Error(
        `Private cerulea-node exited prematurely (code ${exitCode})${err ? `: ${err.slice(0, 300)}` : ''}`,
      );
    }
    const probe = await probeNodeRpc(params.rpcUrl);
    if (probe.ok) {
      return { chain: probe.chain, peerId: probe.peerId };
    }
    await new Promise((r) => setTimeout(r, 750));
  }
  const err = params.getStderr().trim();
  throw new Error(
    `Timed out waiting for private cerulea-node RPC at ${params.rpcUrl}${err ? `: ${err.slice(0, 300)}` : ''}`,
  );
}

/**
 * Spawns an isolated single local `cerulea-node` validator process.
 */
export async function spawnPrivateChainNode(params: {
  deploymentId: string;
  baseDir?: string;
  timeoutMs?: number;
}): Promise<SpawnedPrivateNode> {
  const nodes = await spawnPrivateChainCluster({
    deploymentId: params.deploymentId,
    validatorCount: 1,
    baseDir: params.baseDir,
    timeoutMs: params.timeoutMs,
  });
  return nodes[0];
}

/**
 * Spawns N peer-connected local `cerulea-node` validator processes for a private chain.
 * When validatorCount === 1, runs a single `--dev` authority node.
 * When validatorCount > 1, starts validator 0 as bootnode and peers subsequent validators
 * via `--bootnodes /ip4/127.0.0.1/tcp/<p2pPort>/p2p/<peerId>`.
 */
export async function spawnPrivateChainCluster(params: {
  deploymentId: string;
  validatorCount: number;
  baseDir?: string;
  timeoutMs?: number;
}): Promise<SpawnedPrivateNode[]> {
  const count = Math.max(1, Math.min(9, Math.floor(params.validatorCount || 1)));
  const repoRoot = path.resolve(process.cwd(), '..', '..', '..');
  const timeoutMs = params.timeoutMs ?? 25_000;
  const binOverride = process.env.CERULEA_NODE_BIN?.trim();
  const rootDir = params.baseDir
    ? path.join(params.baseDir, params.deploymentId)
    : path.join(repoRoot, '.data', 'private-chains', params.deploymentId);

  const spawned: SpawnedPrivateNode[] = [];
  let bootnodeMultiaddr: string | undefined;

  try {
    for (let i = 0; i < count; i++) {
      const valName = count === 1 ? 'validator-0' : (VALIDATOR_NAMES[i] ?? `validator-${i}`);
      const rpcPort = await findFreePort();
      const p2pPort = await findFreePort();
      const basePath = count === 1 ? rootDir : path.join(rootDir, valName);
      await fs.mkdir(basePath, { recursive: true });

      const nodeBasePath = process.platform === 'win32' && !binOverride ? toWslPath(basePath) : basePath;
      const nodeArgs: string[] = [
        '--enable-cerulea-extensions',
        '--validator',
        '--base-path',
        nodeBasePath,
        '--port',
        String(p2pPort),
        '--rpc-port',
        String(rpcPort),
        '--rpc-cors',
        'all',
        '--name',
        `cerulea-${params.deploymentId}-${valName}`,
      ];

      if (count === 1) {
        nodeArgs.unshift('--dev');
      } else {
        const devAccount = VALIDATOR_NAMES[i];
        nodeArgs.unshift('--chain', 'local');
        if (devAccount === 'alice' || devAccount === 'bob' || devAccount === 'charlie' || devAccount === 'dave' || devAccount === 'eve' || devAccount === 'ferdie') {
          nodeArgs.push(`--${devAccount}`);
        }
        const nodeKey = crypto.createHash('sha256').update(`${params.deploymentId}:${valName}`).digest('hex');
        nodeArgs.push('--node-key', nodeKey);
        if (bootnodeMultiaddr) {
          nodeArgs.push('--bootnodes', bootnodeMultiaddr);
        }
      }

      const child = launchNodeProcess(nodeArgs, repoRoot);
      let stderrBuf = '';
      let exitCode: number | null = null;
      child.stderr?.on('data', (chunk) => {
        if (stderrBuf.length < 4096) stderrBuf += String(chunk);
      });
      child.on('exit', (code) => {
        exitCode = code ?? -1;
      });

      if (!child.pid) {
        throw new Error(`Failed to start cerulea-node validator ${valName} (no PID returned).`);
      }
      registerChild(params.deploymentId, child);

      const rpcUrl = `http://127.0.0.1:${rpcPort}`;
      const probe = await waitForRpc({
        child,
        rpcUrl,
        timeoutMs,
        getExitCode: () => exitCode,
        getStderr: () => stderrBuf,
      });

      if (i === 0 && probe.peerId) {
        bootnodeMultiaddr = `/ip4/127.0.0.1/tcp/${p2pPort}/p2p/${probe.peerId}`;
      }

      spawned.push({
        id: count === 1 ? `val_${params.deploymentId.slice(-6)}` : `val_${params.deploymentId.slice(-6)}_${i}`,
        name: valName,
        role: 'authority',
        pid: child.pid,
        rpcUrl,
        rpcPort,
        p2pPort,
        basePath,
        chain: probe.chain,
        peerId: probe.peerId,
        isBootnode: i === 0,
        startedAt: new Date().toISOString(),
        status: 'running',
      });
    }
    return spawned;
  } catch (err) {
    stopPrivateChainNode(params.deploymentId);
    throw err;
  }
}

export function stopPrivateChainNode(deploymentId: string): boolean {
  const children = activeProcesses.get(deploymentId);
  if (!children || children.length === 0) return false;
  for (const child of children) {
    try {
      child.kill('SIGTERM');
    } catch {
      /* ignore */
    }
  }
  activeProcesses.delete(deploymentId);
  return true;
}

export function listActivePrivateChains(): Array<{ deploymentId: string; pids: number[] }> {
  return Array.from(activeProcesses.entries()).map(([deploymentId, children]) => ({
    deploymentId,
    pids: children.map((c) => c.pid).filter((p): p is number => typeof p === 'number'),
  }));
}
