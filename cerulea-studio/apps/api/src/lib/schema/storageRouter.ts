import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/** Exact marker written in the local SQL DB for any field anchored on-chain. */
export const ON_CHAIN_DB_MARKER = 'stored_on_chain';

export type FieldStorageTier = 'onchain' | 'database';

export type CollectionStorageMap = Record<string, Record<string, FieldStorageTier>>;

export interface SplitStorageResult {
  onChainPayload: Record<string, unknown>;
  localDbPayload: Record<string, unknown>;
  onChainFields: string[];
  databaseFields: string[];
}

export interface OnChainActionResult {
  ok: true;
  txHash: string;
  blockHash: string;
  blockNumber: number;
  submissionStatus: string;
  raw: Record<string, unknown>;
}

export interface OnChainActionError {
  ok: false;
  error: string;
}

function normalizeTier(raw: unknown): FieldStorageTier {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'onchain' || s === 'on-chain' || s === 'on_chain' || s === 'chain') {
    return 'onchain';
  }
  return 'database';
}

function toFieldKey(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Extracts a normalized `collection -> field -> 'onchain' | 'database'` map
 * from Step 3 `schemaJson` entities and/or canonical Blueprint collections.
 */
export function buildCollectionStorageMap(input: {
  blueprint?: Record<string, any> | null;
  schemaEntities?: Array<{
    name?: string;
    id?: string;
    fields?: Array<{ name?: string; storage?: string; onChain?: boolean }>;
  }> | null;
  fieldStorage?: Record<string, Record<string, string>> | null;
}): CollectionStorageMap {
  const map: CollectionStorageMap = {};

  // 1. From canonical Blueprint collections (optional field-level metadata)
  const cols: any[] = Array.isArray(input.blueprint?.collections) ? input.blueprint.collections : [];
  for (const col of cols) {
    const colId = String(col?.id ?? '').trim();
    if (!colId) continue;
    const entry: Record<string, FieldStorageTier> = {};
    if (Array.isArray(col?.on_chain_fields)) {
      for (const f of col.on_chain_fields) {
        if (typeof f === 'string' && f.trim()) {
          entry[toFieldKey(f)] = 'onchain';
        }
      }
    }
    if (col?.field_storage && typeof col.field_storage === 'object') {
      for (const [k, v] of Object.entries(col.field_storage)) {
        entry[toFieldKey(k)] = normalizeTier(v);
      }
    }
    if (Object.keys(entry).length > 0) {
      map[colId.toLowerCase()] = { ...(map[colId.toLowerCase()] ?? {}), ...entry };
    }
  }

  // 2. From Step 3 `schemaJson.entities`
  if (Array.isArray(input.schemaEntities)) {
    for (const ent of input.schemaEntities) {
      const names = [ent?.name, ent?.id]
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim().toLowerCase());
      if (names.length === 0 || !Array.isArray(ent?.fields)) continue;
      const entry: Record<string, FieldStorageTier> = {};
      for (const f of ent.fields) {
        const fname = String(f?.name ?? '').trim();
        if (!fname) continue;
        const tier: FieldStorageTier = f?.onChain === true ? 'onchain' : normalizeTier(f?.storage);
        entry[toFieldKey(fname)] = tier;
      }
      for (const name of names) {
        map[name] = { ...(map[name] ?? {}), ...entry };
        // Also store snake_case key to match Blueprint 1.2.0 collection IDs
        const snake = name
          .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
          .toLowerCase()
          .replace(/[^a-z0-9_]+/g, '_')
          .replace(/^_+|_+$/g, '');
        if (snake) {
          map[snake] = { ...(map[snake] ?? {}), ...entry };
        }
      }
    }
  }

  // 3. Explicit override map (`fieldStorage`)
  if (input.fieldStorage && typeof input.fieldStorage === 'object') {
    for (const [col, fields] of Object.entries(input.fieldStorage)) {
      if (!fields || typeof fields !== 'object') continue;
      const key = col.trim().toLowerCase();
      const entry: Record<string, FieldStorageTier> = {};
      for (const [fname, tier] of Object.entries(fields)) {
        entry[toFieldKey(fname)] = normalizeTier(tier);
      }
      map[key] = { ...(map[key] ?? {}), ...entry };
    }
  }

  return map;
}

/**
 * Splits a record payload strictly by storage tier:
 * - `onchain` fields go to `onChainPayload`; `localDbPayload` gets ONLY `"stored_on_chain"`.
 * - `database` fields go ONLY to `localDbPayload` and are NEVER sent on-chain.
 */
export function splitRecordByStorage(
  data: Record<string, unknown>,
  collectionFields?: Record<string, FieldStorageTier>,
): SplitStorageResult {
  const onChainPayload: Record<string, unknown> = {};
  const localDbPayload: Record<string, unknown> = {};
  const onChainFields: string[] = [];
  const databaseFields: string[] = [];

  for (const [key, value] of Object.entries(data)) {
    const tier = collectionFields?.[toFieldKey(key)] ?? 'database';
    if (tier === 'onchain') {
      onChainPayload[key] = value;
      localDbPayload[key] = ON_CHAIN_DB_MARKER;
      onChainFields.push(key);
    } else {
      localDbPayload[key] = value;
      databaseFields.push(key);
    }
  }

  return { onChainPayload, localDbPayload, onChainFields, databaseFields };
}

function redactedDefaultForType(
  ty: unknown,
  blueprint: Record<string, any> | null | undefined,
): unknown {
  if (ty === 'Bool') return false;
  if (ty === 'Integer' || ty === 'Timestamp') return 0;
  if (ty === 'Text' || ty === 'Bytes') return '';
  if (ty === 'Identity' || ty === 'Hash') return `0x${'0'.repeat(64)}`;
  if (ty && typeof ty === 'object') {
    const obj = ty as Record<string, any>;
    if ('Optional' in obj) return null;
    if ('Decimal' in obj) return '0';
    if ('List' in obj) return [];
    if ('Enumeration' in obj) {
      const enumId = obj.Enumeration;
      const types: any[] = Array.isArray(blueprint?.types) ? blueprint.types : [];
      const found = types.find((t) => t?.Enumeration?.id === enumId);
      const firstVariant = found?.Enumeration?.variants?.[0];
      return {
        Enumeration: {
          type_id: String(enumId),
          variant: typeof firstVariant === 'string' ? firstVariant : '',
        },
      };
    }
  }
  return '';
}

function toNormalizedKey(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Builds the exact `--args` object for `cerulea-api-bridge execute-action`:
 * - `onchain` fields carry their real values.
 * - `pkField` carries `recordKey`.
 * - `database` fields are strictly redacted to type-safe zero/null values
 *   so private off-chain data never leaks onto the blockchain.
 */
export function buildChainActionArgs(input: {
  blueprint: Record<string, any>;
  actionName: string;
  pkField: string;
  recordKey: string;
  onChainPayload: Record<string, unknown>;
}): Record<string, unknown> {
  const actions: any[] = Array.isArray(input.blueprint?.actions) ? input.blueprint.actions : [];
  const decl = actions.find((a) => String(a?.id ?? '').toLowerCase() === input.actionName.toLowerCase());
  if (!decl || !Array.isArray(decl.params)) {
    return { [input.pkField]: input.recordKey, ...input.onChainPayload };
  }

  const onChainByNorm = new Map<string, unknown>();
  for (const [k, v] of Object.entries(input.onChainPayload)) {
    onChainByNorm.set(toNormalizedKey(k), v);
  }
  const pkNorm = toNormalizedKey(input.pkField);

  const args: Record<string, unknown> = {};
  for (const param of decl.params) {
    const pname = String(param?.name ?? '');
    if (!pname) continue;
    const pNorm = toNormalizedKey(pname);
    if (onChainByNorm.has(pNorm)) {
      const rawVal = onChainByNorm.get(pNorm);
      if (
        typeof rawVal === 'string' &&
        param?.ty &&
        typeof param.ty === 'object' &&
        'Enumeration' in param.ty
      ) {
        args[pname] = {
          Enumeration: {
            type_id: String(param.ty.Enumeration),
            variant: rawVal,
          },
        };
      } else {
        args[pname] = rawVal;
      }
    } else if (pNorm === pkNorm) {
      args[pname] = input.recordKey;
    } else {
      args[pname] = redactedDefaultForType(param?.ty, input.blueprint);
    }
  }
  return args;
}

function repoRootFromApi(): string {
  // apps/api -> Cerulea repo root
  const candidates = [
    path.resolve(process.cwd(), '../../..'),
    path.resolve(process.cwd(), '..'),
    path.resolve(__dirname, '../../../../../..'),
    path.resolve(__dirname, '../../../../..'),
    path.resolve(process.cwd()),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'Cargo.toml'))) return dir;
  }
  return path.resolve(__dirname, '../../../../../..');
}

function toPosixWslPath(winPath: string): string {
  return '/mnt/' + winPath[0].toLowerCase() + winPath.slice(2).replace(/\\/g, '/');
}

/**
 * Executes a real signed Blueprint action against `cerulea-node` via `cerulea-api-bridge`.
 * Never falls back silently if the node or bridge fails.
 */
export async function executeOnChainAction(params: {
  rpcUrl: string;
  deploymentId: string;
  action: string;
  args: Record<string, unknown>;
  budgetLimit?: number;
}): Promise<OnChainActionResult | OnChainActionError> {
  const repoRoot = repoRootFromApi();
  const env = { ...process.env };
  const argsJson = JSON.stringify(params.args);
  const bridgeArgs = [
    'execute-action',
    '--rpc',
    params.rpcUrl,
    '--deployment',
    params.deploymentId,
    '--action',
    params.action,
    '--args',
    argsJson,
    '--budget-limit',
    String(params.budgetLimit ?? 1_000_000),
  ];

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
      timeout: 120_000,
      maxBuffer: 2 * 1024 * 1024,
    });
    const lastLine = stdout.trim().split(/\r?\n/).at(-1) || '{}';
    const parsed = JSON.parse(lastLine) as Record<string, unknown>;
    if (parsed.ok === false || parsed.error) {
      return { ok: false, error: String(parsed.error ?? 'On-chain action rejected by bridge.') };
    }
    return {
      ok: true,
      txHash: String(parsed.txHash ?? ''),
      blockHash: String(parsed.blockHash ?? ''),
      blockNumber: Number(parsed.blockNumber ?? 0),
      submissionStatus: String(parsed.submissionStatus ?? 'finalized'),
      raw: parsed,
    };
  } catch (err: any) {
    const stderr = err?.stderr ? `\n${String(err.stderr).trim()}` : '';
    return { ok: false, error: `${err?.message ?? String(err)}${stderr}` };
  }
}
