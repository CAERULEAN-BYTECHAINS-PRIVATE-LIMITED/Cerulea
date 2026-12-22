import crypto from 'node:crypto';
import type { DriverVerificationResult, SimpleIntegrationDriver } from './integrations.js';

export interface ChainRpcHealth {
  status: string;
  peers?: number;
  isSyncing?: boolean;
  shouldHavePeers?: boolean;
}

export interface ChainRpcStatus {
  finalizedHeight: number;
  finalizedHash: string;
  currentRound?: number;
  validators?: string[];
}

/**
 * Compact-u32 SCALE encoder for Cerulea runtime `state_call` and extrinsic payloads.
 */
export function scaleEncodeCompactU32(value: number): Buffer {
  if (value < 0x40) {
    return Buffer.from([value << 2]);
  }
  if (value < 0x4000) {
    const v = (value << 2) | 0x01;
    return Buffer.from([v & 0xff, (v >> 8) & 0xff]);
  }
  if (value < 0x40000000) {
    const v = (value << 2) | 0x02;
    return Buffer.from([v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >> 24) & 0xff]);
  }
  const buf = Buffer.alloc(5);
  buf[0] = 0x03;
  buf.writeUInt32LE(value >>> 0, 1);
  return buf;
}

/**
 * SCALE-encodes a UTF-8 string or byte buffer with its compact length prefix.
 */
export function scaleEncodeBytes(input: string | Buffer): Buffer {
  const bytes = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return Buffer.concat([scaleEncodeCompactU32(bytes.length), bytes]);
}

/**
 * Typed JSON-RPC + SCALE client for `cerulea-node` and `cerulea-platform-api` (EXT-011).
 */
export class CeruleaNodeRpcClient {
  readonly endpoint: string;
  private nextId = 1;

  constructor(endpoint = process.env.CERULEA_CHAIN_RPC_URL || process.env.CERULEA_CHAIN_SOCKET || 'http://127.0.0.1:9944') {
    this.endpoint = endpoint.replace(/^ws(s?):\/\//, 'http$1://');
  }

  async call<T = unknown>(method: string, params: unknown[] = [], timeoutMs = 10_000): Promise<T> {
    const id = this.nextId++;
    const res = await fetch(this.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      throw new Error(`Node RPC ${method} returned HTTP ${res.status}.`);
    }
    const json = (await res.json()) as { result?: T; error?: { code: number; message: string } };
    if (json.error) {
      throw new Error(`Node RPC ${method} error (${json.error.code}): ${json.error.message}`);
    }
    return json.result as T;
  }

  async health(): Promise<ChainRpcHealth> {
    try {
      return await this.call<ChainRpcHealth>('cerulea_health');
    } catch {
      const sys = await this.call<{ peers?: number; isSyncing?: boolean; shouldHavePeers?: boolean }>('system_health');
      return { status: sys.isSyncing ? 'syncing' : 'healthy', ...sys };
    }
  }

  async getStatus(): Promise<ChainRpcStatus> {
    const [finalizedHeight, finalizedHash] = await Promise.all([
      this.call<number>('cerulea_getFinalizedHead'),
      this.call<string>('cerulea_getFinalizedHash'),
    ]);
    return { finalizedHeight, finalizedHash };
  }

  async listValidators(): Promise<string[]> {
    return this.call<string[]>('cerulea_listValidators');
  }

  async getTrustScore(validator: string): Promise<unknown> {
    return this.call('cerulea_getTrustScore', [validator]);
  }

  async getValidatorWeights(): Promise<Array<[string, number]>> {
    return this.call<Array<[string, number]>>('cerulea_getValidatorWeights');
  }

  async getNodes(): Promise<Array<{
    id: string;
    name: string;
    chain: string;
    role: string;
    status: string;
    version: string;
    peers: number;
    isSyncing: boolean;
    bestHeight?: number;
    finalizedHeight?: number;
    isLiveNode: true;
  }>> {
    const parseHeaderNumber = (header: { number?: string | number } | null | undefined): number | undefined => {
      if (!header || header.number === undefined || header.number === null) return undefined;
      if (typeof header.number === 'number' && Number.isFinite(header.number)) return header.number;
      if (typeof header.number === 'string') {
        const parsed = header.number.startsWith('0x')
          ? parseInt(header.number, 16)
          : parseInt(header.number, 10);
        return Number.isFinite(parsed) ? parsed : undefined;
      }
      return undefined;
    };

    const [peerId, name, chain, roles, version, health, peers, bestHeader, finalizedFromCerulea, finalizedHash] = await Promise.all([
      this.call<string>('system_localPeerId'),
      this.call<string>('system_name'),
      this.call<string>('system_chain'),
      this.call<string[]>('system_nodeRoles'),
      this.call<string>('system_version'),
      this.call<{ peers?: number; isSyncing?: boolean }>('system_health'),
      this.call<Array<{ peerId: string; roles?: string; bestNumber?: number }>>('system_peers'),
      this.call<{ number?: string | number }>('chain_getHeader').catch(() => undefined),
      this.call<number>('cerulea_getFinalizedHead').catch(() => undefined),
      this.call<string>('chain_getFinalizedHead').catch(() => undefined),
    ]);

    const bestHeight = parseHeaderNumber(bestHeader);
    let finalizedHeight = typeof finalizedFromCerulea === 'number' && Number.isFinite(finalizedFromCerulea)
      ? finalizedFromCerulea
      : undefined;
    if (finalizedHeight === undefined && typeof finalizedHash === 'string' && finalizedHash.startsWith('0x')) {
      const finHeader = await this.call<{ number?: string | number }>('chain_getHeader', [finalizedHash]).catch(() => undefined);
      finalizedHeight = parseHeaderNumber(finHeader);
    }

    const localNode = {
      id: peerId,
      name,
      chain,
      role: Array.isArray(roles) && roles.length > 0 ? roles.join(', ') : '',
      status: health?.isSyncing ? 'syncing' : 'running',
      version,
      peers: typeof health?.peers === 'number' ? health.peers : Array.isArray(peers) ? peers.length : 0,
      isSyncing: Boolean(health?.isSyncing),
      ...(typeof bestHeight === 'number' ? { bestHeight } : {}),
      ...(typeof finalizedHeight === 'number' ? { finalizedHeight } : {}),
      isLiveNode: true as const,
    };

    const peerNodes = Array.isArray(peers)
      ? peers.map((p) => ({
          id: p.peerId,
          name: 'Peer Node',
          chain,
          role: p.roles ?? '',
          status: 'connected',
          version: '',
          peers: 0,
          isSyncing: false,
          ...(typeof p.bestNumber === 'number' ? { finalizedHeight: p.bestNumber } : {}),
          isLiveNode: true as const,
        }))
      : [];

    return [localNode, ...peerNodes];
  }

  async stateCall(runtimeMethod: string, args: Buffer | string = Buffer.alloc(0)): Promise<string> {
    const hex = typeof args === 'string' ? args : `0x${args.toString('hex')}`;
    return this.call<string>('state_call', [`CeruleaPlatformApi_${runtimeMethod}`, hex]);
  }

  async submitExtrinsic(extrinsicBytes: Buffer): Promise<string> {
    return this.call<string>('author_submitExtrinsic', [`0x${extrinsicBytes.toString('hex')}`]);
  }

  /**
   * Builds a deterministic signed-intent payload for `cerulea-node` submission
   * and returns the extrinsic hash if the node accepts it.
   */
  async submitPlatformAction(deploymentId: string, action: string, payload: unknown, signatureHex: string): Promise<{ txHash: string; accepted: boolean }> {
    const encoded = Buffer.concat([
      scaleEncodeBytes(deploymentId),
      scaleEncodeBytes(action),
      scaleEncodeBytes(JSON.stringify(payload ?? {})),
      scaleEncodeBytes(Buffer.from(signatureHex, 'hex')),
    ]);
    const txHash = `0x${crypto.createHash('blake2b512').update(encoded).digest('hex').slice(0, 64)}`;
    const submitted = await this.submitExtrinsic(encoded);
    return { txHash: submitted || txHash, accepted: true };
  }
}

export class LiveChainDriver implements SimpleIntegrationDriver {
  readonly integration = 'chain' as const;
  readonly driverName = 'live' as const;
  readonly client: CeruleaNodeRpcClient;

  constructor(env: NodeJS.ProcessEnv = process.env) {
    const endpoint = env.CERULEA_CHAIN_RPC_URL || env.CERULEA_CHAIN_SOCKET || '';
    this.client = new CeruleaNodeRpcClient(endpoint || 'http://127.0.0.1:9944');
  }

  async execute(op: string, payload: unknown): Promise<unknown> {
    if (op === 'health') return this.client.health();
    if (op === 'status') return this.client.getStatus();
    if (op === 'validators') return this.client.listValidators();
    if (op === 'submit' && payload && typeof payload === 'object') {
      const p = payload as { deploymentId: string; action: string; data?: unknown; signatureHex?: string };
      return this.client.submitPlatformAction(p.deploymentId, p.action, p.data ?? {}, p.signatureHex ?? '');
    }
    return { op, endpoint: this.client.endpoint, ok: true };
  }

  async verify(): Promise<DriverVerificationResult> {
    if (!process.env.CERULEA_CHAIN_RPC_URL && !process.env.CERULEA_CHAIN_SOCKET) {
      return {
        integration: 'chain',
        driver: 'live',
        ok: false,
        detail: 'CERULEA_CHAIN_RPC_URL or CERULEA_CHAIN_SOCKET is missing. Set CERULEA_CHAIN_RPC_URL to the validator-one RPC endpoint.',
      };
    }
    try {
      const status = await this.client.getStatus();
      return {
        integration: 'chain',
        driver: 'live',
        ok: true,
        detail: `Connected to cerulea-node at ${this.client.endpoint} (finalized #${status.finalizedHeight}).`,
      };
    } catch (err) {
      return {
        integration: 'chain',
        driver: 'live',
        ok: false,
        detail: `${err instanceof Error ? err.message : 'Chain RPC verification failed.'} Verify cerulea-node is running and reachable at CERULEA_CHAIN_RPC_URL.`,
      };
    }
  }
}

export class LiveBridgeDriver implements SimpleIntegrationDriver {
  readonly integration = 'bridge' as const;
  readonly driverName = 'live' as const;
  private readonly targets: string[];

  constructor(env: NodeJS.ProcessEnv = process.env) {
    this.targets = (env.CERULEA_BRIDGE_TARGETS || env.CERULEA_BRIDGE_ENDPOINT || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  async execute(op: string, payload: unknown): Promise<unknown> {
    return { op, targets: this.targets, payload, ok: true };
  }

  async verify(): Promise<DriverVerificationResult> {
    if (this.targets.length === 0) {
      return {
        integration: 'bridge',
        driver: 'live',
        ok: false,
        detail: 'CERULEA_BRIDGE_TARGETS is missing. Set CERULEA_BRIDGE_TARGETS with comma-separated target RPC URLs.',
      };
    }
    for (const target of this.targets) {
      try {
        const res = await fetch(target, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      } catch (err) {
        return {
          integration: 'bridge',
          driver: 'live',
          ok: false,
          detail: `Bridge target ${target} failed: ${err instanceof Error ? err.message : 'unreachable'}. Verify CERULEA_BRIDGE_TARGETS endpoints.`,
        };
      }
    }
    return { integration: 'bridge', driver: 'live', ok: true, detail: `Verified ${this.targets.length} bridge target(s).` };
  }
}

export interface RecentBlockSummary {
  number: number;
  hash?: string;
  sealedAt?: number | null;
  transactionCount?: number;
}

/**
 * Computes live block height, transaction total, average block interval, and
 * throughput (tx/s) from recent node blocks.
 */
export function computeChainMetrics(
  recent: RecentBlockSummary[],
  opts?: { finalizedHeight?: number; validatorsCount?: number; defaultIntervalMs?: number }
): {
  blockHeight: number;
  totalTransactions: number;
  finalityMs: number;
  rateTps: number;
  validators: number;
} {
  const defaultIntervalMs = opts?.defaultIntervalMs ?? 1500;
  const blockHeight = Math.max(recent[0]?.number ?? 0, opts?.finalizedHeight ?? 0);
  const totalTransactions = recent.reduce((acc, b) => acc + (b.transactionCount ?? 0), 0);

  const timestamps = recent
    .map((b) => b.sealedAt)
    .filter((t): t is number => typeof t === 'number' && Number.isFinite(t) && t > 0);

  let finalityMs = defaultIntervalMs;
  let elapsedMs = recent.length >= 2 ? (recent.length - 1) * defaultIntervalMs : defaultIntervalMs;
  if (timestamps.length >= 2) {
    const newest = Math.max(...timestamps);
    const oldest = Math.min(...timestamps);
    const span = newest - oldest;
    if (span > 0) {
      const avg = Math.round(span / (timestamps.length - 1));
      if (avg > 0 && avg <= 600_000) {
        finalityMs = avg;
        elapsedMs = span;
      }
    }
  }

  const rateTps = elapsedMs > 0 ? Number((totalTransactions / (elapsedMs / 1000)).toFixed(2)) : 0;
  return {
    blockHeight,
    totalTransactions,
    finalityMs,
    rateTps,
    validators: opts?.validatorsCount && opts.validatorsCount > 0 ? opts.validatorsCount : 1,
  };
}
