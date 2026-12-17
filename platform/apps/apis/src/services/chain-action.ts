import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';

const execFileAsync = promisify(execFile);

export interface ChainActionDeployment {
  status?: string;
  deploymentId?: string;
  rpcUrl?: string;
}

function validateChain(chain: ChainActionDeployment): asserts chain is Required<ChainActionDeployment> {
  if (chain.status !== 'active' || !/^0x[0-9a-fA-F]{64}$/.test(chain.deploymentId || '')) {
    throw new Error('The project has no active on-chain Blueprint deployment.');
  }
  if (!/^https?:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(chain.rpcUrl || '')) {
    throw new Error('The saved chain RPC address is invalid.');
  }
}

async function runChainBridge(bridgeArgs: string[], maxBuffer = 1024 * 1024): Promise<Record<string, unknown>> {
  const repoRoot = path.resolve(process.cwd(), '..', '..', '..');
  const configuredBinary = process.env.CERULEA_API_BRIDGE_BIN;
  const env = { ...process.env };
  let binary: string;
  let commandArgs: string[];
  if (configuredBinary) {
    binary = configuredBinary;
    commandArgs = bridgeArgs;
  } else if (process.platform === 'win32') {
    const posixRoot = '/mnt/' + repoRoot[0].toLowerCase() + repoRoot.slice(2).replace(/\\/g, '/');
    const quote = (value: string) => `'${value.replace(/'/g, "'\\''")}'`;
    const release = `${posixRoot}/target/release/cerulea-api-bridge`;
    const debug = `${posixRoot}/target/debug/cerulea-api-bridge`;
    const script = `cd ${quote(posixRoot)} && if [ -x ${quote(release)} ]; then ${quote(release)} ${bridgeArgs.map(quote).join(' ')}; else ${quote(debug)} ${bridgeArgs.map(quote).join(' ')}; fi`;
    binary = 'wsl';
    commandArgs = ['-e', 'bash', '-lc', script];
    if (env.CERULEA_BRIDGE_SIGNER_URI) {
      const entries = (env.WSLENV || '').split(':').filter(Boolean);
      if (!entries.some((entry) => entry.split('/')[0] === 'CERULEA_BRIDGE_SIGNER_URI')) {
        entries.push('CERULEA_BRIDGE_SIGNER_URI/u');
      }
      env.WSLENV = entries.join(':');
    }
  } else {
    binary = path.join(repoRoot, 'target', 'release', 'cerulea-api-bridge');
    commandArgs = bridgeArgs;
  }
  const { stdout } = await execFileAsync(binary, commandArgs, {
    cwd: repoRoot,
    env,
    timeout: 120_000,
    maxBuffer,
  });
  const lastLine = stdout.trim().split(/\r?\n/).at(-1);
  const result = JSON.parse(lastLine || '{}') as Record<string, unknown>;
  if (result.ok !== true) throw new Error('The chain bridge refused the request.');
  return result;
}

export async function executeChainAction(
  chain: ChainActionDeployment,
  action: string,
  args: Record<string, unknown>,
  options?: { calldata?: string; budgetLimit?: number },
): Promise<{ txHash: string; submissionStatus: string }> {
  validateChain(chain);
  if (!action || Buffer.byteLength(action, 'utf8') > 128) {
    throw new Error('The action name is empty or above the chain limit.');
  }
  const calldata = options?.calldata ?? '0x';
  const budgetLimit = options?.budgetLimit ?? 1_000_000;
  if (!/^0x(?:[0-9a-fA-F]{2})*$/.test(calldata)
    || !Number.isSafeInteger(budgetLimit) || budgetLimit <= 0) {
    throw new Error('EVM calldata or action budget is invalid.');
  }
  const bridgeArgs = [
    'execute-action',
    '--rpc', chain.rpcUrl!,
    '--deployment', chain.deploymentId!,
    '--action', action,
    '--args', JSON.stringify(args),
    '--calldata', calldata,
    '--budget-limit', String(budgetLimit),
  ];
  const result = await runChainBridge(bridgeArgs);
  if (typeof result.txHash !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(result.txHash) || result.submissionStatus !== 'finalized') {
    throw new Error('The bridge did not confirm a finalized on-chain action.');
  }
  return { txHash: result.txHash, submissionStatus: result.submissionStatus };
}

export async function selectChainSubstrate(
  chain: ChainActionDeployment,
  substrate: 'native' | 'wasm' | 'evm',
  action?: string,
): Promise<{ txHash: string; substrate: string }> {
  validateChain(chain);
  const bridgeArgs = [
    'select-substrate',
    '--rpc', chain.rpcUrl!,
    '--deployment', chain.deploymentId!,
    '--substrate', substrate,
  ];
  if (action) {
    if (Buffer.byteLength(action, 'utf8') > 128) {
      throw new Error('The action name is above the chain limit.');
    }
    bridgeArgs.push('--action', action);
  }
  const result = await runChainBridge(bridgeArgs);
  if (typeof result.txHash !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(result.txHash) || result.submissionStatus !== 'finalized') {
    throw new Error('The bridge did not confirm the finalized on-chain substrate selection.');
  }
  return {
    txHash: result.txHash,
    substrate: typeof result.substrate === 'string' ? result.substrate : substrate,
  };
}

export interface ChainSurfaceRecord {
  id: string;
  collection: string;
  recordKey: string;
  dataJson: string;
  createdAt: string;
}

export async function readChainRecords(
  chain: ChainActionDeployment,
  collections: string[],
  limit = 50,
): Promise<ChainSurfaceRecord[]> {
  validateChain(chain);
  if (collections.length < 1 || collections.length > 128 || new Set(collections).size !== collections.length
    || collections.some((collection) => !/^[a-z][a-z0-9_]{0,127}$/.test(collection))
    || !Number.isInteger(limit) || limit < 1 || limit > 200) {
    throw new Error('The chain collection name or record limit is invalid.');
  }
  const result = await runChainBridge([
    'read-records', '--rpc', chain.rpcUrl, '--deployment', chain.deploymentId,
    ...collections.flatMap((collection) => ['--collection', collection]), '--limit', String(limit),
  ], 16 * 1024 * 1024);
  if (!Array.isArray(result.records) || result.records.length > limit) {
    throw new Error('The chain bridge returned an invalid record list.');
  }
  return result.records.map((record) => {
    if (!record || typeof record !== 'object') throw new Error('The chain bridge returned an invalid record.');
    const item = record as Record<string, unknown>;
    if (typeof item.id !== 'string' || typeof item.collection !== 'string' || !collections.includes(item.collection)
      || typeof item.recordKey !== 'string' || !/^0x(?:[0-9a-f]{2})+$/i.test(item.recordKey)
      || typeof item.createdAt !== 'string' || !Object.prototype.hasOwnProperty.call(item, 'data')) {
      throw new Error('The chain bridge returned an invalid record identity.');
    }
    return { id: item.id, collection: item.collection, recordKey: item.recordKey,
      dataJson: JSON.stringify(item.data), createdAt: item.createdAt };
  });
}
