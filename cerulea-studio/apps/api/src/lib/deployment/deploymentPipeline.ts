import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { eq } from 'drizzle-orm';
import { getDb } from '../../db/client';
import {
  deployments,
  deploymentRuns,
  deploymentStages,
  managedChains,
} from '../../db/schema';
import { compileCanonicalBlueprint } from './blueprintCompiler';
import {
  cleanupChainDir,
  effectiveValidatorCount,
  provisionChainDirsAndGenesis,
  resolveChainSpec,
  spawnValidatorNodes,
  stopChainProcesses,
  tailChainLogs,
} from './chainLauncher';
import { buildCollectionStorageMap, ON_CHAIN_DB_MARKER } from '../schema/storageRouter';
import { extractCollectionsFromBlueprint, provisionProjectDb } from '../schema/projectDb';
import { startDynamicChainIndexer, stopDynamicChainIndexer } from '../../indexer/index';

const execFileAsync = promisify(execFile);

export type DeploymentTargetMode = 'existing_network' | 'local_private' | 'live_host';

export interface ExecuteDeploymentInput {
  deploymentId: string;
  projectId: string;
  projectName: string;
  targetMode: DeploymentTargetMode;
  blueprint: Record<string, any>;
  schemaEntities?: Array<{
    name?: string;
    id?: string;
    fields?: Array<{ name?: string; storage?: string; onChain?: boolean }>;
  }> | null;
  substrate?: 'native' | 'wasm' | 'evm';
  dcfProfile?: string;
  region?: string;
  validatorCount?: number;
  chainSpec?: string;
  existingRpcUrl?: string | null;
  actor?: string;
}

export interface ExecuteDeploymentResult {
  ok: boolean;
  deploymentId: string;
  status: 'active' | 'failed' | 'rolled_back';
  targetMode: DeploymentTargetMode;
  blueprintHash: string;
  manifestHash: string;
  chainDeploymentId: string | null;
  rpcUrl: string | null;
  rpcPort: number | null;
  p2pPort: number | null;
  genesisHash: string | null;
  surfaceBasePath: string | null;
  logs: string[];
  error?: string;
}

function repoRootFromApi(): string {
  const candidates = [
    path.resolve(process.cwd(), '../../..'),
    path.resolve(process.cwd(), '..'),
    path.resolve(__dirname, '../../../../..'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'Cargo.toml'))) return dir;
  }
  return path.resolve(process.cwd(), '../../..');
}

function toPosixWslPath(winPath: string): string {
  return '/mnt/' + winPath[0].toLowerCase() + winPath.slice(2).replace(/\\/g, '/');
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

async function runBridgeCommand(bridgeArgs: string[], timeoutMs = 90_000): Promise<Record<string, any>> {
  const repoRoot = repoRootFromApi();
  const env = { ...process.env };
  let binary: string;
  let commandArgs: string[];

  if (process.platform === 'win32') {
    const posixRoot = toPosixWslPath(repoRoot);
    const release = `${posixRoot}/target/release/cerulea-api-bridge`;
    const debug = `${posixRoot}/target/debug/cerulea-api-bridge`;
    const script = `cd ${shellQuote(posixRoot)} && if [ -x ${shellQuote(release)} ]; then ${shellQuote(release)} ${bridgeArgs.map(shellQuote).join(' ')}; else ${shellQuote(debug)} ${bridgeArgs.map(shellQuote).join(' ')}; fi`;
    binary = 'wsl';
    commandArgs = ['-e', 'bash', '-lc', script];
    if (env.CERULEA_BRIDGE_SIGNER_URI) {
      const entries = (env.WSLENV || '').split(':').filter(Boolean);
      if (!entries.some((e) => e.split('/')[0] === 'CERULEA_BRIDGE_SIGNER_URI')) {
        entries.push('CERULEA_BRIDGE_SIGNER_URI/u');
      }
      env.WSLENV = entries.join(':');
    }
  } else {
    const release = path.join(repoRoot, 'target', 'release', 'cerulea-api-bridge');
    const debug = path.join(repoRoot, 'target', 'debug', 'cerulea-api-bridge');
    binary = fs.existsSync(release) ? release : debug;
    commandArgs = bridgeArgs;
  }

  const { stdout } = await execFileAsync(binary, commandArgs, {
    cwd: repoRoot,
    env,
    timeout: timeoutMs,
    maxBuffer: 4 * 1024 * 1024,
  });
  const lastLine = stdout.trim().split(/\r?\n/).at(-1) || '{}';
  return JSON.parse(lastLine) as Record<string, any>;
}

async function probeHeadBlock(rpcUrl: string): Promise<number | null> {
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'chain_getHeader', params: [] }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { result?: { number?: string } };
    return body.result?.number ? parseInt(body.result.number, 16) : null;
  } catch {
    return null;
  }
}

async function recordStage(
  deploymentId: string,
  stageNumber: number,
  name: string,
  status: 'running' | 'passed' | 'failed' | 'rolled_back',
  detail: string,
  startedAt: number,
  endedAt?: number | null,
  error?: string | null,
): Promise<void> {
  const db = getDb();
  await db
    .insert(deploymentStages)
    .values({
      deploymentId,
      stageNumber,
      name,
      status,
      startedAt,
      endedAt: endedAt ?? null,
      detail,
      error: error ?? null,
    })
    .onConflictDoUpdate({
      target: [deploymentStages.deploymentId, deploymentStages.stageNumber],
      set: {
        name,
        status,
        endedAt: endedAt ?? null,
        detail,
        error: error ?? null,
      },
    });
}

function extractShortError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const stderr = (err as any)?.stderr ? `\n${String((err as any).stderr)}` : '';
  const lines = `${raw}${stderr}`.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return lines.find((l) => /^Error:/i.test(l) || /^Caused by:/i.test(l)) ?? lines.at(-1) ?? raw;
}

/**
 * Executes the full SRS 7-stage deployment pipeline (`API-037`..`API-043`)
 * with strict reverse rollback if any stage fails.
 */
export async function executeDeploymentPipeline(
  input: ExecuteDeploymentInput,
): Promise<ExecuteDeploymentResult> {
  const db = getDb();
  const logs: string[] = [];
  const substrate = input.substrate ?? 'native';
  const targetMode: DeploymentTargetMode = input.targetMode;
  const actor = input.actor?.trim() || 'studio';
  const requestedValidators = Math.max(1, Math.min(input.validatorCount ?? 1, 5));
  const resolvedSpec = input.targetMode === 'local_private'
    ? resolveChainSpec(requestedValidators, input.chainSpec)
    : (input.chainSpec ?? 'dev');
  const validatorCount = input.targetMode === 'local_private'
    ? effectiveValidatorCount(requestedValidators, resolvedSpec)
    : requestedValidators;
  const runStartedAt = Date.now();

  let blueprintHash = '';
  let manifestHash = '';
  let chainDeploymentId: string | null = null;
  let rpcUrl: string | null = null;
  let rpcPort: number | null = null;
  let p2pPort: number | null = null;
  let genesisHash: string | null = null;
  let basePath: string | null = null;
  let spawnedPids: number[] = [];
  let surfaceRegistered = false;
  let currentStage = 0;

  await db.insert(deploymentRuns).values({
    deploymentId: input.deploymentId,
    projectId: input.projectId,
    status: 'running',
    targetMode,
    actor,
    startedAt: runStartedAt,
  });

  const rollback = async (reason: string): Promise<void> => {
    logs.push(`> ROLLBACK initiated: ${reason}`);
    if (rpcUrl && targetMode === 'local_private') {
      try {
        const rpcPost = async (method: string, params: unknown[] = []) => {
          const res = await fetch(rpcUrl!, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
          });
          return ((await res.json()) as { result?: any }).result;
        };
        const headHeader = await rpcPost('chain_getHeader');
        const headNum = headHeader?.number ? parseInt(headHeader.number, 16) : -1;
        const finHash = await rpcPost('chain_getFinalizedHead');
        const finHeader = finHash ? await rpcPost('chain_getHeader', [finHash]) : null;
        const finNum = finHeader?.number ? parseInt(finHeader.number, 16) : -1;
        const health = await rpcPost('system_health');
        const pending = await rpcPost('author_pendingExtrinsics');
        logs.push(
          `> [DIAG] Pre-rollback chain state: head #${headNum}, finalized #${finNum}, peers: ${health?.peers ?? '?'}, pendingTxs: ${Array.isArray(pending) ? pending.length : '?'}`,
        );
      } catch (diagErr) {
        logs.push(`> [DIAG] Could not query RPC state before rollback: ${extractShortError(diagErr)}`);
      }
    }
    if (basePath && targetMode === 'local_private') {
      const logsSrc = path.join(basePath, 'logs');
      if (fs.existsSync(logsSrc)) {
        const diagDest = path.join(path.dirname(basePath), '..', 'failed-logs', input.deploymentId);
        try {
          fs.mkdirSync(diagDest, { recursive: true });
          for (const f of fs.readdirSync(logsSrc)) {
            fs.copyFileSync(path.join(logsSrc, f), path.join(diagDest, f));
          }
          logs.push(`> [DIAG] Preserved validator logs at ${diagDest}`);
        } catch {
          // Best-effort diagnostics
        }
      }
      const n0Tail = tailChainLogs(basePath, 0, 25);
      if (n0Tail.trim()) {
        logs.push(`> [DIAG] node-0.log tail:\n${n0Tail}`);
      }
    }
    if (surfaceRegistered) {
      stopDynamicChainIndexer(input.deploymentId);
      await db.delete(deployments).where(eq(deployments.deploymentId, input.deploymentId));
      await recordStage(input.deploymentId, 5, 'Publish', 'rolled_back', 'Removed surface deployment record', Date.now(), Date.now());
    }
    if (spawnedPids.length > 0 || basePath) {
      await stopChainProcesses(spawnedPids, basePath ?? undefined);
      await db
        .update(managedChains)
        .set({ status: 'stopped', pidsJson: '[]', updatedAt: Date.now() })
        .where(eq(managedChains.deploymentId, input.deploymentId));
      await recordStage(input.deploymentId, 3, 'Start', 'rolled_back', `Stopped ${spawnedPids.length} validator process(es)`, Date.now(), Date.now());
    }
    if (basePath && targetMode === 'local_private') {
      cleanupChainDir(basePath);
      await db
        .update(managedChains)
        .set({ status: 'stopped', pidsJson: '[]', updatedAt: Date.now() })
        .where(eq(managedChains.deploymentId, input.deploymentId));
      await recordStage(input.deploymentId, 2, 'Provision', 'rolled_back', 'Cleaned allocated chain directory and released ports', Date.now(), Date.now());
    }
  };

  try {
    // ── Stage 1: Verify (API-038) ────────────────────────────────────────────
    currentStage = 1;
    const s1 = Date.now();
    await recordStage(input.deploymentId, 1, 'Verify', 'running', 'Compiling Blueprint and validating target', s1);
    logs.push(`> [Stage 1/7 Verify] Compiling canonical Blueprint for ${input.projectName} (${targetMode})...`);

    const compiled = compileCanonicalBlueprint(input.blueprint, { substrate });
    if (!compiled.ok) {
      const msg = compiled.diagnostics[0]?.message ?? 'Blueprint failed compiler validation.';
      throw new Error(msg);
    }
    blueprintHash = compiled.blueprintHash;
    manifestHash = compiled.manifestHash;

    if (targetMode === 'existing_network') {
      const candidateRpc = input.existingRpcUrl?.trim() || process.env.CERULEA_NODE_RPC_URL || 'http://127.0.0.1:9944';
      const head = await probeHeadBlock(candidateRpc);
      if (head === null) {
        throw new Error(`Existing network RPC unreachable at ${candidateRpc}.`);
      }
      rpcUrl = candidateRpc;
      logs.push(`> [Stage 1/7 Verify] Compiler passed (${compiled.accessManifests.length} manifests). Existing RPC reachable at block #${head}.`);
    } else if (targetMode === 'live_host' && !process.env.CERULEA_CONTROL_PLANE_KEY?.trim()) {
      throw new Error('live_host target requires CERULEA_CONTROL_PLANE_KEY to be configured.');
    } else {
      logs.push(`> [Stage 1/7 Verify] Compiler passed (${compiled.accessManifests.length} manifests, hash ${manifestHash.slice(0, 12)}...).`);
    }
    await recordStage(input.deploymentId, 1, 'Verify', 'passed', `Compiler passed (${compiled.accessManifests.length} manifests)`, s1, Date.now());

    // ── Stage 2: Provision (API-039) ─────────────────────────────────────────
    currentStage = 2;
    const s2 = Date.now();
    await recordStage(input.deploymentId, 2, 'Provision', 'running', 'Allocating storage, ports, and genesis', s2);
    if (targetMode === 'local_private') {
      const existingChains = await db.select().from(managedChains);
      const reserved = new Set<number>();
      for (const c of existingChains) {
        if (c.status === 'running' || c.status === 'provisioning') {
          for (let i = 0; i < Math.max(1, c.validatorCount); i++) {
            reserved.add(c.rpcPort + i);
            reserved.add(c.p2pPort + i);
          }
        }
      }
      const prov = await provisionChainDirsAndGenesis({
        deploymentId: input.deploymentId,
        projectName: input.projectName,
        validatorCount,
        chainSpec: resolvedSpec,
        reservedPorts: reserved,
      });
      basePath = prov.basePath;
      rpcPort = prov.rpcPort;
      p2pPort = prov.p2pPort;
      rpcUrl = prov.rpcUrl;
      await db.insert(managedChains).values({
        deploymentId: input.deploymentId,
        projectId: input.projectId,
        targetMode,
        chainSpec: prov.chainSpec,
        chainId: prov.chainId,
        dcfProfile: input.dcfProfile ?? 'DCF',
        region: input.region ?? 'local',
        rpcUrl: prov.rpcUrl,
        rpcPort: prov.rpcPort,
        p2pPort: prov.p2pPort,
        basePath: prov.basePath,
        genesisPath: prov.genesisPath,
        validatorCount,
        status: 'provisioning',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      logs.push(`> [Stage 2/7 Provision] Allocated chain ${prov.chainId} (spec: ${prov.chainSpec}, RPC: ${prov.rpcPort}, P2P: ${prov.p2pPort}).`);
      await recordStage(input.deploymentId, 2, 'Provision', 'passed', `Genesis created (${prov.chainSpec}), RPC ${prov.rpcPort}, P2P ${prov.p2pPort}`, s2, Date.now());
    } else {
      logs.push(`> [Stage 2/7 Provision] Existing network mode: skipped local chain allocation.`);
      await recordStage(input.deploymentId, 2, 'Provision', 'passed', 'Skipped (existing network mode)', s2, Date.now());
    }

    // ── Stage 3: Start (API-039 / API-043) ───────────────────────────────────
    currentStage = 3;
    const s3 = Date.now();
    await recordStage(input.deploymentId, 3, 'Start', 'running', 'Starting validator processes', s3);
    if (targetMode === 'local_private' && basePath && rpcPort && p2pPort) {
      const genesisPath = path.join(basePath, 'genesis.json');
      const started = await spawnValidatorNodes({
        deploymentId: input.deploymentId,
        basePath,
        genesisPath,
        rpcPort,
        p2pPort,
        validatorCount,
      });
      spawnedPids = started.pids;
      genesisHash = started.genesisHash;
      await db
        .update(managedChains)
        .set({
          genesisHash: started.genesisHash,
          pidsJson: JSON.stringify(started.pids),
          status: 'running',
          updatedAt: Date.now(),
        })
        .where(eq(managedChains.deploymentId, input.deploymentId));
      logs.push(`> [Stage 3/7 Start] Private chain live at ${started.rpcUrl} (head #${started.headBlock}, finalized #${started.finalizedBlock}, peers: ${started.peerCount}, PIDs: ${started.pids.join(', ')}).`);
      await recordStage(input.deploymentId, 3, 'Start', 'passed', `Running at ${started.rpcUrl} (block #${started.headBlock}, finalized #${started.finalizedBlock}, peers ${started.peerCount})`, s3, Date.now());
    } else {
      logs.push(`> [Stage 3/7 Start] Connected to existing chain at ${rpcUrl}.`);
      await recordStage(input.deploymentId, 3, 'Start', 'passed', `Using existing RPC ${rpcUrl}`, s3, Date.now());
    }

    // ── Stage 4: Install & Seed Roles (API-040) ──────────────────────────────
    currentStage = 4;
    const s4 = Date.now();
    await recordStage(input.deploymentId, 4, 'Install', 'running', 'Installing Blueprint and seeding roles', s4);
    const bpDir = path.join(repoRootFromApi(), '.data', 'blueprints');
    fs.mkdirSync(bpDir, { recursive: true });
    const bpFile = path.join(bpDir, `${input.deploymentId}.json`);
    fs.writeFileSync(bpFile, JSON.stringify(input.blueprint, null, 2), 'utf8');
    const bpInputArg = process.platform === 'win32' ? toPosixWslPath(bpFile) : bpFile;

    const installParsed = await runBridgeCommand([
      'install-blueprint',
      '--rpc',
      rpcUrl!,
      '--input',
      bpInputArg,
      '--substrate',
      substrate,
    ], 120_000);
    if (installParsed.ok !== true) {
      throw new Error(String(installParsed.error ?? 'install-blueprint failed.'));
    }
    chainDeploymentId = String(installParsed.deploymentId ?? '');
    logs.push(`> [Stage 4/7 Install] Finalized Blueprint ${chainDeploymentId} (block #${installParsed.blockNumber}, tx ${String(installParsed.txHash).slice(0, 14)}...).`);

    const declaredRoles = Array.isArray(input.blueprint?.identities?.roles) ? input.blueprint.identities.roles : [];
    const initialRole = typeof declaredRoles[0]?.id === 'string' ? declaredRoles[0].id : 'owner';
    const roleParsed = await runBridgeCommand([
      'grant-role',
      '--rpc',
      rpcUrl!,
      '--deployment',
      chainDeploymentId,
      '--role',
      initialRole,
    ], 90_000);
    if (roleParsed.ok !== true) {
      throw new Error(String(roleParsed.error ?? 'grant-role failed.'));
    }
    logs.push(`> [Stage 4/7 Install] Seeded role '${initialRole}' for ${roleParsed.account} (block #${roleParsed.blockNumber}).`);
    await recordStage(input.deploymentId, 4, 'Install', 'passed', `Blueprint ${chainDeploymentId.slice(0, 14)}... + role '${initialRole}'`, s4, Date.now());

    // ── Stage 5: Publish Surface (API-040 / API-044) ─────────────────────────
    currentStage = 5;
    const s5 = Date.now();
    await recordStage(input.deploymentId, 5, 'Publish', 'running', 'Registering generated surface', s5);
    const storageMap = buildCollectionStorageMap({
      blueprint: input.blueprint,
      schemaEntities: input.schemaEntities ?? null,
    });
    const persistedManifest = {
      ...compiled.deploymentManifest,
      storageMap,
      chainDeploymentId,
      rpcUrl,
      rpcPort,
      p2pPort,
      genesisHash,
      targetMode,
      onChainMarker: ON_CHAIN_DB_MARKER,
    };
    const now = Date.now();
    await db
      .insert(deployments)
      .values({
        deploymentId: input.deploymentId,
        projectId: input.projectId,
        blueprintHash,
        manifestHash,
        blueprintJson: JSON.stringify(input.blueprint),
        manifestJson: JSON.stringify(persistedManifest),
        substrate,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: deployments.deploymentId,
        set: {
          blueprintHash,
          manifestHash,
          blueprintJson: JSON.stringify(input.blueprint),
          manifestJson: JSON.stringify(persistedManifest),
          substrate,
          status: 'active',
          updatedAt: now,
        },
      });
    surfaceRegistered = true;
    // OPS-002: provision dedicated per-project PostgreSQL schema with real collection tables
    const projectCollections = extractCollectionsFromBlueprint(input.blueprint, input.schemaEntities ?? null);
    const provisionedDb = await provisionProjectDb(input.projectId, projectCollections);
    logs.push(`> [Stage 5/7 Publish] Provisioned per-project DB at ${provisionedDb.dbPath} (${provisionedDb.tables.length} table(s)).`);
    if (targetMode === 'local_private' && rpcUrl) {
      startDynamicChainIndexer(input.deploymentId, rpcUrl);
    }
    const surfaceBasePath = `/v1/surface/${input.deploymentId}`;
    logs.push(`> [Stage 5/7 Publish] Surface active at ${surfaceBasePath} (${Object.keys(storageMap).length} storage-mapped collections).`);
    await recordStage(input.deploymentId, 5, 'Publish', 'passed', `Surface active at ${surfaceBasePath}`, s5, Date.now());

    // ── Stage 6: Health Suite (API-041) ──────────────────────────────────────
    currentStage = 6;
    const s6 = Date.now();
    await recordStage(input.deploymentId, 6, 'Health', 'running', 'Verifying role, RPC, and chain readback', s6);
    const rolesCheck = await runBridgeCommand([
      'actor-roles',
      '--rpc',
      rpcUrl!,
      '--deployment',
      chainDeploymentId,
    ], 30_000);
    const hasSeededRole = Array.isArray(rolesCheck.roles) && rolesCheck.roles.includes(initialRole);
    if (!hasSeededRole) {
      throw new Error(`Health check failed: expected actor role '${initialRole}' on ${chainDeploymentId}.`);
    }
    const finalHead = await probeHeadBlock(rpcUrl!);
    if (finalHead === null) {
      throw new Error(`Health check failed: RPC ${rpcUrl} stopped responding.`);
    }
    const health = {
      rpcReachable: true,
      headBlock: finalHead,
      seededRoleVerified: initialRole,
      surfaceActive: true,
    };
    logs.push(`> [Stage 6/7 Health] Passed (head #${finalHead}, role '${initialRole}' verified on-chain).`);
    await recordStage(input.deploymentId, 6, 'Health', 'passed', `Head #${finalHead}, role '${initialRole}' verified`, s6, Date.now());

    // ── Stage 7: Record (API-041) ────────────────────────────────────────────
    currentStage = 7;
    const s7 = Date.now();
    await recordStage(input.deploymentId, 7, 'Record', 'passed', 'Deployment finalized and recorded', s7, Date.now());
    logs.push(`> [Stage 7/7 Record] Deployment ${input.deploymentId} active (chain RPC: ${rpcUrl}).`);

    await db
      .update(deploymentRuns)
      .set({
        status: 'active',
        blueprintHash,
        manifestHash,
        chainDeploymentId,
        rpcUrl: rpcUrl!,
        healthJson: JSON.stringify(health),
        logsJson: JSON.stringify(logs),
        endedAt: Date.now(),
      })
      .where(eq(deploymentRuns.deploymentId, input.deploymentId));

    return {
      ok: true,
      deploymentId: input.deploymentId,
      status: 'active',
      targetMode,
      blueprintHash,
      manifestHash,
      chainDeploymentId,
      rpcUrl,
      rpcPort,
      p2pPort,
      genesisHash,
      surfaceBasePath,
      logs,
    };
  } catch (err) {
    const message = extractShortError(err);
    const stageNames = ['', 'Verify', 'Provision', 'Start', 'Install', 'Publish', 'Health', 'Record'];
    await recordStage(
      input.deploymentId,
      currentStage || 1,
      stageNames[currentStage] || 'Verify',
      'failed',
      message,
      Date.now(),
      Date.now(),
      message,
    );
    await rollback(message);
    logs.push(`> ERROR [STAGE_${currentStage}_FAILED]: ${message}`);

    await db
      .update(deploymentRuns)
      .set({
        status: 'rolled_back',
        blueprintHash,
        manifestHash,
        chainDeploymentId: chainDeploymentId ?? '',
        rpcUrl: rpcUrl ?? '',
        logsJson: JSON.stringify(logs),
        endedAt: Date.now(),
      })
      .where(eq(deploymentRuns.deploymentId, input.deploymentId));

    return {
      ok: false,
      deploymentId: input.deploymentId,
      status: 'rolled_back',
      targetMode,
      blueprintHash,
      manifestHash,
      chainDeploymentId,
      rpcUrl,
      rpcPort,
      p2pPort,
      genesisHash,
      surfaceBasePath: null,
      logs,
      error: message,
    };
  }
}
