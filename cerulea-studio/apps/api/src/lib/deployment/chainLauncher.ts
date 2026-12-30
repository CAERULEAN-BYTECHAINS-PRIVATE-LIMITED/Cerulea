import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface ChainProvisionResult {
  basePath: string;
  genesisPath: string;
  chainSpec: string;
  chainId: string;
  rpcPort: number;
  p2pPort: number;
  rpcUrl: string;
}

export interface ChainStartResult {
  rpcUrl: string;
  rpcPort: number;
  p2pPort: number;
  genesisHash: string;
  headBlock: number;
  finalizedBlock: number;
  pids: number[];
  peerCount: number;
}

function repoRootFromApi(): string {
  const candidates = [
    path.resolve(process.cwd(), '../../..'),
    path.resolve(process.cwd(), '..'),
    path.resolve(__dirname, '../../../../../..'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'Cargo.toml'))) return dir;
  }
  return path.resolve(process.cwd(), '../../..');
}

export function chainsRootDir(): string {
  return path.join(repoRootFromApi(), '.data', 'chains');
}

function toPosixWslPath(winPath: string): string {
  return '/mnt/' + winPath[0].toLowerCase() + winPath.slice(2).replace(/\\/g, '/');
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

function resolveNodeBinaryExpr(repoRoot: string): { isWsl: boolean; binaryPath: string } {
  const release = path.join(repoRoot, 'target', 'release', 'cerulea-node');
  const debug = path.join(repoRoot, 'target', 'debug', 'cerulea-node');
  if (process.platform === 'win32') {
    const posixRelease = toPosixWslPath(release);
    const posixDebug = toPosixWslPath(debug);
    return {
      isWsl: true,
      binaryPath: `if [ -x ${shellQuote(posixRelease)} ]; then echo ${shellQuote(posixRelease)}; else echo ${shellQuote(posixDebug)}; fi`,
    };
  }
  return {
    isWsl: false,
    binaryPath: fs.existsSync(release) ? release : debug,
  };
}

/**
 * Picks the appropriate `cerulea-node` chain spec and minimum validator count
 * so the launched network always clears the DCF 67% finality threshold:
 * - Licensed (`CERULEA_CONTROL_PLANE_KEY` set): `private`.
 * - Unlicensed local dev:
 *   - 1 validator -> `dev` (Alice = 100%)
 *   - 2..3 validators -> `local` (Alice, Bob, Charlie = 3/3; 2/3 alone is 66.6% < 67%)
 *   - 4+ validators -> `multi_validator` (Alice..Eve)
 */
export function resolveChainSpec(validatorCount: number, explicitSpec?: string): string {
  const hasControlPlaneKey = Boolean(process.env.CERULEA_CONTROL_PLANE_KEY?.trim());
  if (explicitSpec === 'private' || explicitSpec === 'public_access') {
    if (!hasControlPlaneKey) {
      throw new Error(
        `Chain spec '${explicitSpec}' requires CERULEA_CONTROL_PLANE_KEY to be set.`,
      );
    }
    return explicitSpec;
  }
  if (explicitSpec === 'dev' || explicitSpec === 'local' || explicitSpec === 'multi_validator') {
    return explicitSpec;
  }
  if (hasControlPlaneKey) return 'private';
  if (validatorCount >= 4) return 'multi_validator';
  if (validatorCount >= 2) return 'local';
  return 'dev';
}

export function effectiveValidatorCount(requested: number, chainSpec: string): number {
  if (chainSpec === 'dev') return 1;
  if (chainSpec === 'local') return Math.max(3, Math.min(requested, 3));
  if (chainSpec === 'multi_validator') return Math.max(4, Math.min(requested, 5));
  return Math.max(1, Math.min(requested, 5));
}

function probePortAvailable(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen(port, '127.0.0.1');
  });
}

export async function allocateFreePort(startPort: number, reserved: Set<number>): Promise<number> {
  let port = startPort;
  while (port < 65535) {
    if (!reserved.has(port) && (await probePortAvailable(port))) {
      reserved.add(port);
      return port;
    }
    port += 1;
  }
  throw new Error(`No free TCP port available starting from ${startPort}.`);
}

export async function provisionChainDirsAndGenesis(input: {
  deploymentId: string;
  projectName: string;
  validatorCount: number;
  chainSpec?: string;
  reservedPorts: Set<number>;
}): Promise<ChainProvisionResult> {
  const repoRoot = repoRootFromApi();
  const basePath = path.join(chainsRootDir(), input.deploymentId);
  const logsDir = path.join(basePath, 'logs');
  fs.mkdirSync(logsDir, { recursive: true });
  for (let i = 0; i < input.validatorCount; i++) {
    fs.mkdirSync(path.join(basePath, `validator-${i}`), { recursive: true });
  }

  const rpcPort = await allocateFreePort(9955, input.reservedPorts);
  const p2pPort = await allocateFreePort(30344, input.reservedPorts);
  const chainSpec = resolveChainSpec(input.validatorCount, input.chainSpec);
  const chainId = `cerulea_${input.deploymentId.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
  const genesisPath = path.join(basePath, 'genesis.json');

  // Generate raw chain spec via `cerulea-node build-spec`
  const rawSpecPath = path.join(basePath, 'genesis.base.json');
  const nodeBin = resolveNodeBinaryExpr(repoRoot);
  if (nodeBin.isWsl) {
    const posixRoot = toPosixWslPath(repoRoot);
    const posixRelease = toPosixWslPath(path.join(repoRoot, 'target', 'release', 'cerulea-node'));
    const posixDebug = toPosixWslPath(path.join(repoRoot, 'target', 'debug', 'cerulea-node'));
    const posixOut = toPosixWslPath(rawSpecPath);
    const script = `cd ${shellQuote(posixRoot)} && BIN=$(if [ -x ${shellQuote(posixRelease)} ]; then echo ${shellQuote(posixRelease)}; else echo ${shellQuote(posixDebug)}; fi) && "$BIN" build-spec --chain ${shellQuote(chainSpec)} --raw > ${shellQuote(posixOut)}`;
    await execFileAsync('wsl', ['-e', 'bash', '-lc', script], {
      cwd: repoRoot,
      env: process.env,
      timeout: 60_000,
    });
  } else {
    const { stdout } = await execFileAsync(nodeBin.binaryPath, ['build-spec', '--chain', chainSpec, '--raw'], {
      cwd: repoRoot,
      env: process.env,
      maxBuffer: 32 * 1024 * 1024,
      timeout: 60_000,
    });
    fs.writeFileSync(rawSpecPath, stdout, 'utf8');
  }

  const parsed = JSON.parse(fs.readFileSync(rawSpecPath, 'utf8')) as Record<string, any>;
  parsed.name = `${input.projectName} (${input.deploymentId})`;
  parsed.id = chainId;
  // Isolate libp2p network protocol so private chains can never peer with public or sibling chains.
  parsed.protocolId = chainId;
  fs.writeFileSync(genesisPath, JSON.stringify(parsed, null, 2), 'utf8');

  return {
    basePath,
    genesisPath,
    chainSpec,
    chainId,
    rpcPort,
    p2pPort,
    rpcUrl: `http://127.0.0.1:${rpcPort}`,
  };
}

async function jsonRpc<T = any>(rpcUrl: string, method: string, params: unknown[] = []): Promise<T> {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) {
    throw new Error(`RPC ${method} failed with HTTP ${res.status}`);
  }
  const body = (await res.json()) as { result?: T; error?: { message?: string } };
  if (body.error) {
    throw new Error(`RPC ${method} error: ${body.error.message ?? JSON.stringify(body.error)}`);
  }
  return body.result as T;
}

export async function waitForChainReady(
  rpcUrl: string,
  expectedMinBlock = 1,
  timeoutMs = 45_000,
  options?: {
    expectedMinPeers?: number;
    requireFinalized?: boolean;
    basePath?: string;
  },
): Promise<{ genesisHash: string; headBlock: number; finalizedBlock: number; peerCount: number }> {
  const expectedMinPeers = Math.max(0, options?.expectedMinPeers ?? 0);
  const requireFinalized = Boolean(options?.requireFinalized);
  const deadline = Date.now() + timeoutMs;
  let lastError: string | null = null;
  let lastHead = 0;
  let lastFinalized = 0;
  let lastPeers = 0;

  while (Date.now() < deadline) {
    try {
      const header = await jsonRpc<{ number?: string }>(rpcUrl, 'chain_getHeader');
      const headBlock = header?.number ? parseInt(header.number, 16) : 0;
      lastHead = headBlock;

      let finalizedBlock = 0;
      try {
        const finHash = await jsonRpc<string>(rpcUrl, 'chain_getFinalizedHead');
        if (finHash) {
          const finHeader = await jsonRpc<{ number?: string }>(rpcUrl, 'chain_getHeader', [finHash]);
          finalizedBlock = finHeader?.number ? parseInt(finHeader.number, 16) : 0;
        }
      } catch {
        finalizedBlock = 0;
      }
      lastFinalized = finalizedBlock;

      const health = await jsonRpc<{ peers?: number }>(rpcUrl, 'system_health').catch(() => ({ peers: 0 }));
      const peerCount = Number(health?.peers ?? 0);
      lastPeers = peerCount;

      const blockOk = headBlock >= expectedMinBlock;
      const peersOk = peerCount >= expectedMinPeers;
      const finOk = !requireFinalized || finalizedBlock >= expectedMinBlock;

      if (blockOk && peersOk && finOk) {
        const genesisHash = await jsonRpc<string>(rpcUrl, 'chain_getBlockHash', [0]);
        return {
          genesisHash: String(genesisHash ?? ''),
          headBlock,
          finalizedBlock,
          peerCount,
        };
      }
    } catch (err: any) {
      lastError = err?.message ?? String(err);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }

  const logSnippet = options?.basePath ? tailChainLogs(options.basePath, 0, 20) : '';
  const suffix = logSnippet ? `\nLast node-0.log lines:\n${logSnippet}` : '';
  throw new Error(
    `Chain at ${rpcUrl} did not become ready within ${timeoutMs}ms ` +
      `(head #${lastHead}/${expectedMinBlock}, finalized #${lastFinalized}${requireFinalized ? `/${expectedMinBlock}` : ''}, ` +
      `peers ${lastPeers}/${expectedMinPeers}, lastError: ${lastError ?? 'none'}).${suffix}`,
  );
}

function validatorFlag(index: number): string {
  const names = ['--alice', '--bob', '--charlie', '--dave', '--eve', '--ferdie'];
  return names[index] ?? '--alice';
}

export async function spawnValidatorNodes(input: {
  deploymentId: string;
  basePath: string;
  genesisPath: string;
  rpcPort: number;
  p2pPort: number;
  validatorCount: number;
  rpcOrigin?: string;
}): Promise<ChainStartResult> {
  const repoRoot = repoRootFromApi();
  const count = Math.max(1, Math.min(input.validatorCount, 5));
  const pids: number[] = [];
  const safeOrigin = input.rpcOrigin?.trim() || 'http://127.0.0.1:0';
  const knownPeerMultiaddrs: string[] = [];

  try {
    for (let i = 0; i < count; i++) {
      const valDir = path.join(input.basePath, `validator-${i}`);
      const logPath = path.join(input.basePath, 'logs', `node-${i}.log`);
      const pidFilePath = path.join(valDir, 'node.pid');
      fs.mkdirSync(valDir, { recursive: true });
      fs.mkdirSync(path.dirname(logPath), { recursive: true });

      const rpcPort = input.rpcPort + i;
      const p2pPort = input.p2pPort + i;
      const listenAddr = `/ip4/127.0.0.1/tcp/${p2pPort}`;
      const nodeArgs = [
        '--chain',
        process.platform === 'win32' ? toPosixWslPath(input.genesisPath) : input.genesisPath,
        '--base-path',
        process.platform === 'win32' ? toPosixWslPath(valDir) : valDir,
        '--rpc-port',
        String(rpcPort),
        '--listen-addr',
        listenAddr,
        '--public-addr',
        listenAddr,
        validatorFlag(i),
        '--validator',
        '--enable-cerulea-extensions',
        '--no-mdns',
        '--rpc-methods',
        'safe',
        '--rpc-cors',
        safeOrigin,
        '--no-telemetry',
      ];
      // Wire full mesh using explicit --bootnodes and --reserved-nodes because --no-mdns disables LAN discovery.
      for (const addr of knownPeerMultiaddrs) {
        nodeArgs.push('--bootnodes', addr);
        nodeArgs.push('--reserved-nodes', addr);
      }

      let child;
      if (process.platform === 'win32') {
        const posixRelease = toPosixWslPath(path.join(repoRoot, 'target', 'release', 'cerulea-node'));
        const posixDebug = toPosixWslPath(path.join(repoRoot, 'target', 'debug', 'cerulea-node'));
        const posixLog = toPosixWslPath(logPath);
        const posixPid = toPosixWslPath(pidFilePath);
        const script =
          `BIN=$(if [ -x ${shellQuote(posixRelease)} ]; then echo ${shellQuote(posixRelease)}; else echo ${shellQuote(posixDebug)}; fi); ` +
          `echo $$ > ${shellQuote(posixPid)}; ` +
          `exec "$BIN" ${nodeArgs.map(shellQuote).join(' ')} >> ${shellQuote(posixLog)} 2>&1`;
        child = spawn('wsl', ['-e', 'bash', '-lc', script], {
          cwd: repoRoot,
          detached: true,
          stdio: 'ignore',
        });
      } else {
        const outFd = fs.openSync(logPath, 'a');
        const bin = resolveNodeBinaryExpr(repoRoot).binaryPath;
        child = spawn(bin, nodeArgs, {
          cwd: repoRoot,
          detached: true,
          stdio: ['ignore', outFd, outFd],
        });
        if (child.pid) {
          fs.writeFileSync(pidFilePath, String(child.pid), 'utf8');
        }
      }
      child.unref();
      if (child.pid) pids.push(child.pid);

      if (count > 1 && i < count - 1) {
        const vRpc = `http://127.0.0.1:${rpcPort}`;
        const deadline = Date.now() + 25_000;
        let resolvedAddr: string | null = null;
        while (Date.now() < deadline && !resolvedAddr) {
          try {
            const peerId = await jsonRpc<string>(vRpc, 'system_localPeerId');
            if (peerId) {
              resolvedAddr = `/ip4/127.0.0.1/tcp/${p2pPort}/p2p/${peerId}`;
            }
          } catch {
            await new Promise((r) => setTimeout(r, 500));
          }
        }
        if (!resolvedAddr) {
          const logSnippet = tailChainLogs(input.basePath, i, 20);
          throw new Error(
            `Validator ${i} (${validatorFlag(i)}) on ${vRpc} did not expose system_localPeerId within 25s; cannot mesh remaining validators.` +
              (logSnippet ? `\nLast node-${i}.log lines:\n${logSnippet}` : ''),
          );
        }
        knownPeerMultiaddrs.push(resolvedAddr);
      }
    }

    const rpcUrl = `http://127.0.0.1:${input.rpcPort}`;
    const ready = await waitForChainReady(rpcUrl, 1, 75_000, {
      expectedMinPeers: count > 1 ? count - 1 : 0,
      requireFinalized: true,
      basePath: input.basePath,
    });
    return {
      rpcUrl,
      rpcPort: input.rpcPort,
      p2pPort: input.p2pPort,
      genesisHash: ready.genesisHash,
      headBlock: ready.headBlock,
      finalizedBlock: ready.finalizedBlock,
      pids,
      peerCount: ready.peerCount,
    };
  } catch (err) {
    await stopChainProcesses(pids, input.basePath);
    throw err;
  }
}

export async function stopChainProcesses(pids: number[], basePath?: string): Promise<void> {
  // On Windows/WSL, kill the inner Linux cerulea-node PIDs recorded in validator-*/node.pid first
  // so no orphaned node keeps holding RPC/P2P ports after the wsl.exe wrapper terminates.
  if (process.platform === 'win32' && basePath && fs.existsSync(basePath)) {
    const linuxPids: number[] = [];
    for (const entry of fs.readdirSync(basePath)) {
      if (!entry.startsWith('validator-')) continue;
      const pidFile = path.join(basePath, entry, 'node.pid');
      if (!fs.existsSync(pidFile)) continue;
      const parsed = Number.parseInt(fs.readFileSync(pidFile, 'utf8').trim(), 10);
      if (Number.isInteger(parsed) && parsed > 0) linuxPids.push(parsed);
    }
    if (linuxPids.length > 0) {
      const pidList = linuxPids.join(' ');
      await execFileAsync('wsl', ['-e', 'bash', '-lc', `kill -TERM ${pidList} 2>/dev/null || true; sleep 1; kill -KILL ${pidList} 2>/dev/null || true`], {
        timeout: 15_000,
      }).catch(() => undefined);
    }
  }

  for (const pid of pids) {
    if (!Number.isInteger(pid) || pid <= 0) continue;
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      // Already exited
    }
  }
  await new Promise((r) => setTimeout(r, 1000));
  for (const pid of pids) {
    if (!Number.isInteger(pid) || pid <= 0) continue;
    try {
      process.kill(pid, 0);
      process.kill(pid, 'SIGKILL');
    } catch {
      // Already exited
    }
  }
}

export function cleanupChainDir(basePath: string): void {
  const root = path.resolve(chainsRootDir());
  const target = path.resolve(basePath);
  if (target.startsWith(root) && target !== root && fs.existsSync(target)) {
    fs.rmSync(target, { recursive: true, force: true });
  }
}

export function tailChainLogs(basePath: string, validatorIndex = 0, maxLines = 120): string {
  const logPath = path.join(basePath, 'logs', `node-${validatorIndex}.log`);
  if (!fs.existsSync(logPath)) return '';
  const lines = fs.readFileSync(logPath, 'utf8').split(/\r?\n/);
  return lines.slice(-maxLines).join('\n');
}
