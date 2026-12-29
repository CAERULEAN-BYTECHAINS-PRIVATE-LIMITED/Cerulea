/**
 * Connection manager — one CeruleaNodeClient per chain, lazily created.
 * Reads RPC_WS_PUBLIC / RPC_WS_PRIVATE from environment.
 */
import { CeruleaNodeClient } from './rpc-client';

type ChainKey = string;

const WS_ENV: Record<string, string> = {
  public:  'RPC_WS_PUBLIC',
  private: 'RPC_WS_PRIVATE',
};

const dynamicWsUrls = new Map<string, string>();
const clientCache   = new Map<ChainKey, CeruleaNodeClient>();
const connecting    = new Map<ChainKey, Promise<CeruleaNodeClient>>();

export function registerDynamicChain(chain: string, rpcUrl: string): void {
  const wsUrl = rpcUrl.replace(/^http:\/\//i, 'ws://').replace(/^https:\/\//i, 'wss://');
  dynamicWsUrls.set(chain, wsUrl);
}

export function unregisterDynamicChain(chain: string): void {
  dynamicWsUrls.delete(chain);
  const cached = clientCache.get(chain);
  if (cached) {
    cached.disconnect();
    clientCache.delete(chain);
  }
}

export async function getClient(chain: ChainKey): Promise<CeruleaNodeClient> {
  const cached = clientCache.get(chain);
  if (cached?.isConnected) return cached;

  const inflight = connecting.get(chain);
  if (inflight) return inflight;

  const wsUrl = dynamicWsUrls.get(chain) ?? (WS_ENV[chain] ? process.env[WS_ENV[chain]] : undefined);
  if (!wsUrl) throw new Error(`[node] No WebSocket RPC configured for chain '${chain}'`);

  console.log(`[node] Connecting to ${chain} chain at ${wsUrl}`);

  const promise = (async () => {
    const client = new CeruleaNodeClient(wsUrl);
    await client.connect();
    clientCache.set(chain, client);
    console.log(`[node] Connected to ${chain} chain`);
    return client;
  })();

  connecting.set(chain, promise);
  promise.finally(() => connecting.delete(chain)).catch(() => {});
  return promise;
}

export async function disconnectAll(): Promise<void> {
  for (const [chain, client] of clientCache) {
    console.log(`[node] Disconnecting ${chain} chain`);
    client.disconnect();
  }
  clientCache.clear();
}

export function isChainConfigured(chain: ChainKey): boolean {
  return dynamicWsUrls.has(chain) || (WS_ENV[chain] ? !!process.env[WS_ENV[chain]] : false);
}
