import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface OnChainInstallResult {
  ok: true;
  deploymentId: string;
  txHash: string;
  blockHash: string;
  blockNumber: number;
  submissionStatus: string;
  substrate: string;
  collections: string[];
}

export interface OnChainInstallError {
  ok: false;
  error: string;
}

function repoRootFromFrontend(): string {
  // apps/frontend -> Cerulea repo root
  return path.resolve(process.cwd(), '..', '..', '..');
}

function toPosixWslPath(winPath: string): string {
  return '/mnt/' + winPath[0].toLowerCase() + winPath.slice(2).replace(/\\/g, '/');
}

/**
 * Builds a canonical minimal `cerulea_blueprint::Blueprint` JSON document
 * carrying the project header and all selected module IDs in `composition`.
 * Matches every serde field of `cerulea-blueprint` v1.2.0 verbatim so
 * `cerulea-api-bridge install-blueprint` passes round-trip verification.
 */
export function buildCanonicalBlueprintJson(input: {
  name: string;
  summary: string;
  owner: string;
  moduleIds: string[];
  revision?: number;
}) {
  const safeName = (input.name || 'Cerulea Project').trim();
  const safeSummary = (input.summary || `${safeName} deployed via Cerulea Studio`).trim();
  const safeOwner = (input.owner || 'studio').trim();

  return {
    meta: {
      name: safeName,
      summary: safeSummary,
      owner: safeOwner,
      version: {
        schema: { major: 1, minor: 2, patch: 0 },
        revision: input.revision ?? 1,
      },
      substrate: 'Native',
    },
    types: [],
    collections: [],
    identities: {
      units: [],
      roles: [
        {
          id: 'owner',
          unit: null,
          requires: [],
          title: 'Project Owner',
          summary: 'Administers project records, approvals, and policy updates.',
        },
        {
          id: 'member',
          unit: null,
          requires: [],
          title: 'Member',
          summary: 'Reads permitted project records.',
        },
      ],
      credentials: [],
      delegations: [],
    },
    permissions: {
      entries: [
        {
          role: 'owner',
          collection: 'records',
          capability: 'Read',
          fields: 'EveryField',
          rows: 'EveryRow',
          purposes: ['service_delivery', 'audit_record'],
        },
        {
          role: 'owner',
          collection: 'records',
          capability: 'Insert',
          fields: 'EveryField',
          rows: 'EveryRow',
          purposes: ['service_delivery', 'audit_record'],
        },
        {
          role: 'owner',
          collection: 'records',
          capability: 'Update',
          fields: 'EveryField',
          rows: 'EveryRow',
          purposes: ['service_delivery', 'audit_record'],
        },
        {
          role: 'owner',
          collection: 'records',
          capability: 'Delete',
          fields: 'EveryField',
          rows: 'EveryRow',
          purposes: ['service_delivery', 'audit_record'],
        },
        {
          role: 'member',
          collection: 'records',
          capability: 'Read',
          fields: 'EveryField',
          rows: 'EveryRow',
          purposes: ['service_delivery'],
        },
      ],
    },
    rules: {
      invariants: [],
      preconditions: [],
    },
    actions: [],
    workflows: [],
    events: [],
    views: [],
    integrations: {
      feeds: [],
      bridges: [],
      triggers: [],
    },
    governance: {
      authority: {
        roles: ['owner'],
        threshold_percent: 67,
        minimum_voters: 1,
        multi_org: null,
      },
      quorum: [
        { class: 'Structural', threshold_percent: 80, minimum_voters: 1, delay_millis: 86_400_000 },
      ],
      process: {
        stages: [
          {
            id: 'review',
            roles: ['owner'],
            duration_millis: 86_400_000,
            summary: 'Review proposed change before approval.',
          },
        ],
      },
    },
    economics: {
      unit: { code: 'USD', name: 'US Dollar', scale: 2 },
      sheets: [],
      amounts: [],
      limits: [],
    },
    blocks: [],
    composition: {
      outcomes: [],
      modules: input.moduleIds.map((id) => ({
        id,
        name: null,
        params: {},
      })),
      links: [],
    },
  };
}

/**
 * Fetches a fully populated canonical `cerulea-blueprint` v1.2.0 document
 * from Cerulea APIs (`GET /v1/blueprints/canonical/:templateId`), patches
 * project metadata, and merges any extra user-selected module IDs.
 */
export async function fetchCanonicalBlueprintFromApi(input: {
  apiBase: string;
  templateId: string;
  name: string;
  summary: string;
  owner: string;
  moduleIds: string[];
}): Promise<{ ok: true; blueprint: Record<string, unknown>; contentHash: string } | { ok: false; error: string }> {
  const url = `${input.apiBase.replace(/\/+$/, '')}/v1/blueprints/canonical/${encodeURIComponent(input.templateId)}`;
  try {
    const res = await fetch(url, { cache: 'no-store' });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || !json.blueprint || typeof json.blueprint !== 'object') {
      return {
        ok: false,
        error: String(json.error ?? `Failed to fetch canonical Blueprint for template '${input.templateId}' (HTTP ${res.status}).`),
      };
    }

    const bp = json.blueprint as Record<string, any>;
    bp.meta = {
      ...(bp.meta ?? {}),
      name: (input.name || bp.meta?.name || 'Cerulea Project').trim(),
      summary: (input.summary || bp.meta?.summary || `${input.name} deployed via Cerulea Studio`).trim(),
      owner: (input.owner || bp.meta?.owner || 'studio').trim(),
    };

    const existingMods: Array<{ id: string; name: string | null; params: Record<string, unknown> }> =
      Array.isArray(bp.composition?.modules) ? bp.composition.modules : [];
    const existingIds = new Set(existingMods.map((m) => m.id));
    for (const id of input.moduleIds) {
      if (!existingIds.has(id)) {
        existingMods.push({ id, name: null, params: {} });
        existingIds.add(id);
      }
    }
    bp.composition = {
      outcomes: Array.isArray(bp.composition?.outcomes) ? bp.composition.outcomes : [],
      modules: existingMods,
      links: Array.isArray(bp.composition?.links) ? bp.composition.links : [],
      ...(Array.isArray(bp.composition?.contributions) && bp.composition.contributions.length > 0
        ? { contributions: bp.composition.contributions }
        : {}),
    };

    return {
      ok: true,
      blueprint: bp,
      contentHash: String(json.contentHash ?? ''),
    };
  } catch (err: any) {
    return { ok: false, error: err?.message ?? String(err) };
  }
}

/**
 * Writes the canonical Blueprint JSON to `.data/blueprints/<projectId>.json`
 * and invokes `target/release/cerulea-api-bridge install-blueprint` against
 * the running `cerulea-node` RPC.
 */
export async function installBlueprintOnChain(params: {
  projectId: string;
  rpcUrl: string;
  blueprint: Record<string, unknown>;
  substrate?: 'native' | 'wasm' | 'evm';
}): Promise<OnChainInstallResult | OnChainInstallError> {
  const repoRoot = repoRootFromFrontend();
  const outDir = path.join(process.cwd(), '.data', 'blueprints');
  fs.mkdirSync(outDir, { recursive: true });
  const bpFile = path.join(outDir, `${params.projectId}.json`);
  fs.writeFileSync(bpFile, JSON.stringify(params.blueprint, null, 2), 'utf8');

  const substrate = params.substrate ?? 'native';
  const env = { ...process.env };
  let binary: string;
  let commandArgs: string[];

  if (process.platform === 'win32') {
    const posixRoot = toPosixWslPath(repoRoot);
    const posixInput = toPosixWslPath(bpFile);
    const release = `${posixRoot}/target/release/cerulea-api-bridge`;
    const debug = `${posixRoot}/target/debug/cerulea-api-bridge`;
    const quote = (v: string) => `'${v.replace(/'/g, "'\\''")}'`;
    const bridgeArgs = [
      'install-blueprint',
      '--rpc',
      params.rpcUrl,
      '--input',
      posixInput,
      '--substrate',
      substrate,
    ];
    const script = `cd ${quote(posixRoot)} && if [ -x ${quote(release)} ]; then ${quote(release)} ${bridgeArgs.map(quote).join(' ')}; else ${quote(debug)} ${bridgeArgs.map(quote).join(' ')}; fi`;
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
    commandArgs = [
      'install-blueprint',
      '--rpc',
      params.rpcUrl,
      '--input',
      bpFile,
      '--substrate',
      substrate,
    ];
  }

  try {
    const { stdout } = await execFileAsync(binary, commandArgs, {
      cwd: repoRoot,
      env,
      timeout: 120_000,
      maxBuffer: 2 * 1024 * 1024,
    });
    const lastLine = stdout.trim().split(/\r?\n/).at(-1) || '{}';
    const parsed = JSON.parse(lastLine) as Record<string, unknown>;
    if (parsed.ok !== true) {
      return { ok: false, error: String(parsed.error ?? 'Bridge rejected Blueprint install.') };
    }
    return {
      ok: true,
      deploymentId: String(parsed.deploymentId ?? ''),
      txHash: String(parsed.txHash ?? ''),
      blockHash: String(parsed.blockHash ?? ''),
      blockNumber: Number(parsed.blockNumber ?? 0),
      submissionStatus: String(parsed.submissionStatus ?? 'finalized'),
      substrate: String(parsed.substrate ?? 'Native'),
      collections: Array.isArray(parsed.collections) ? parsed.collections.map(String) : [],
    };
  } catch (err: any) {
    const stderr = err?.stderr ? `\n${String(err.stderr).trim()}` : '';
    return { ok: false, error: `${err?.message ?? String(err)}${stderr}` };
  }
}

export interface GrantRoleResult {
  ok: true;
  deploymentId: string;
  role: string;
  account: string;
  registeredAccount: boolean;
  txHash: string;
  blockHash: string;
  blockNumber: number;
}

/**
 * Seeds the deployment signer's Blueprint role on-chain (`API-040`).
 * Auto-registers the account in `Identity::Accounts` if absent.
 */
export async function grantRoleOnChain(params: {
  rpcUrl: string;
  deploymentId: string;
  role: string;
  account?: string;
}): Promise<GrantRoleResult | OnChainInstallError> {
  const repoRoot = repoRootFromFrontend();
  const env = { ...process.env };
  const bridgeArgs = [
    'grant-role',
    '--rpc',
    params.rpcUrl,
    '--deployment',
    params.deploymentId,
    '--role',
    params.role,
  ];
  if (params.account?.trim()) {
    bridgeArgs.push('--account', params.account.trim());
  }

  let binary: string;
  let commandArgs: string[];

  if (process.platform === 'win32') {
    const posixRoot = toPosixWslPath(repoRoot);
    const release = `${posixRoot}/target/release/cerulea-api-bridge`;
    const debug = `${posixRoot}/target/debug/cerulea-api-bridge`;
    const quote = (v: string) => `'${v.replace(/'/g, "'\\''")}'`;
    const script = `cd ${quote(posixRoot)} && if [ -x ${quote(release)} ]; then ${quote(release)} ${bridgeArgs.map(quote).join(' ')}; else ${quote(debug)} ${bridgeArgs.map(quote).join(' ')}; fi`;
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

  try {
    const { stdout } = await execFileAsync(binary, commandArgs, {
      cwd: repoRoot,
      env,
      timeout: 60_000,
      maxBuffer: 2 * 1024 * 1024,
    });
    const lastLine = stdout.trim().split(/\r?\n/).at(-1) || '{}';
    const parsed = JSON.parse(lastLine) as Record<string, unknown>;
    if (parsed.ok !== true) {
      return { ok: false, error: String(parsed.error ?? 'Bridge rejected role assignment.') };
    }
    return {
      ok: true,
      deploymentId: String(parsed.deploymentId ?? params.deploymentId),
      role: String(parsed.role ?? params.role),
      account: String(parsed.account ?? ''),
      registeredAccount: Boolean(parsed.registeredAccount),
      txHash: String(parsed.txHash ?? ''),
      blockHash: String(parsed.blockHash ?? ''),
      blockNumber: Number(parsed.blockNumber ?? 0),
    };
  } catch (err: any) {
    const stderr = err?.stderr ? `\n${String(err.stderr).trim()}` : '';
    return { ok: false, error: `${err?.message ?? String(err)}${stderr}` };
  }
}
