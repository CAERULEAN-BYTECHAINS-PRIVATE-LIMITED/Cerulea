import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { nanoid } from 'nanoid';
import type { ApisStore } from '../db/store.js';
import { CeruleaNodeRpcClient, computeChainMetrics, type RecentBlockSummary } from '../drivers/chain-rpc.js';
import { validateOutboundTarget } from '../drivers/integrations.js';
import type { CeruleaMode } from '../config.js';

type SseSubscriber = {
  id: string;
  res: ServerResponse;
};

const subscribers = new Map<string, Set<SseSubscriber>>();

let chainWatcherStop: (() => void) | null = null;
let chainWatcherUrl: string | null = null;

/**
 * Maintains a live WebSocket (`chain_subscribeNewHeads`) + RPC fallback bridge
 * to `cerulea-node` while at least one Explorer SSE client is subscribed.
 */
export function ensureExplorerChainWatcher(chainRpcUrl: string, store?: ApisStore): void {
  const subs = subscribers.get('explorer-global');
  if (!subs || subs.size === 0 || !chainRpcUrl) return;
  if (chainWatcherStop && chainWatcherUrl === chainRpcUrl) return;
  if (chainWatcherStop) {
    chainWatcherStop();
    chainWatcherStop = null;
  }

  chainWatcherUrl = chainRpcUrl;
  let stopped = false;
  let lastEmittedBlock = -1;
  let ws: WebSocket | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  const rpc = new CeruleaNodeRpcClient(chainRpcUrl);

  const emitLatestFromRpc = async (knownHeight?: number) => {
    if (stopped) return;
    const activeSubs = subscribers.get('explorer-global');
    if (!activeSubs || activeSubs.size === 0) {
      stop();
      return;
    }
    try {
      const [recentRes, valsRes, txsRes] = await Promise.allSettled([
        rpc.call<Array<RecentBlockSummary & {
          parentHash?: string;
          stateRoot?: string;
          author?: string | null;
          slotRank?: number | null;
          committee?: Array<{ validator: string }>;
          domainRoots?: string[];
          commitWeight?: number | string;
        }>>('cerulea_getRecentBlocks', [10, null], 2000),
        rpc.listValidators(),
        rpc.call<Array<{
          hash: string;
          blockNumber: number;
          blockHash?: string;
          actor?: string | null;
          action: string;
          class: string;
          domain?: string[];
          status: string;
          events?: string[];
        }>>('cerulea_getRecentTransactions', [25, null], 2000),
      ]);
      const recent = recentRes.status === 'fulfilled' && Array.isArray(recentRes.value) ? recentRes.value : [];
      const validators = valsRes.status === 'fulfilled' && Array.isArray(valsRes.value) ? valsRes.value.length : undefined;
      const nodeTxs = txsRes.status === 'fulfilled' && Array.isArray(txsRes.value) ? txsRes.value : [];
      if (store) {
        for (const b of recent) {
          await store.upsertExplorerBlock({
            height: b.number,
            hash: b.hash || '',
            parentHash: b.parentHash,
            stateRoot: b.stateRoot,
            author: b.author || 'validator-1',
            slotRank: b.slotRank ?? 1,
            committee: (b.committee ?? []).map((c) => c.validator),
            domainRoots: b.domainRoots ?? [],
            txCount: b.transactionCount ?? 0,
            commitWeight: Number(b.commitWeight ?? 100),
            timestamp: b.sealedAt ? new Date(b.sealedAt).toISOString() : new Date().toISOString(),
          });
        }
        for (const tx of nodeTxs) {
          await store.upsertExplorerTransaction({
            hash: tx.hash,
            block: tx.blockNumber,
            blockHash: tx.blockHash,
            actor: tx.actor || 'system',
            action: tx.action,
            class: tx.class || 'routine',
            domain: Array.isArray(tx.domain) && tx.domain.length > 0 ? tx.domain.join(', ') : 'system',
            status: tx.status === 'finalised' ? 'finalized' : tx.status,
            inclusionProof: { stateRoot: tx.blockHash || '', siblings: [] },
            linkedEvents: (tx.events ?? []).map((ev) => ({ event: ev, actor: tx.actor || 'system' })),
            timestamp: new Date().toISOString(),
          });
        }
      }
      const metrics = computeChainMetrics(recent, {
        finalizedHeight: knownHeight,
        validatorsCount: validators,
      });
      if (metrics.blockHeight > 0 && metrics.blockHeight !== lastEmittedBlock) {
        lastEmittedBlock = metrics.blockHeight;
        publishDeploymentEvent('explorer-global', 'block', {
          latestBlock: metrics.blockHeight,
          totalTransactions: metrics.totalTransactions,
          finalityMs: metrics.finalityMs,
          rateTps: metrics.rateTps,
          ...(validators !== undefined ? { validators: metrics.validators } : {}),
          ts: new Date().toISOString(),
        });
      }
    } catch {
      /* node unreachable; will retry */
    }
  };

  const startFallbackPoll = () => {
    if (stopped || pollTimer) return;
    pollTimer = setInterval(() => {
      void emitLatestFromRpc();
    }, 1500);
    pollTimer.unref();
  };

  const stopFallbackPoll = () => {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  };

  const connectWs = () => {
    if (stopped || typeof globalThis.WebSocket !== 'function') {
      startFallbackPoll();
      return;
    }
    try {
      const wsUrl = chainRpcUrl.replace(/^http(s?):\/\//, 'ws$1://');
      ws = new globalThis.WebSocket(wsUrl);
      ws.addEventListener('open', () => {
        if (stopped || !ws) return;
        stopFallbackPoll();
        ws.send(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'chain_subscribeNewHeads', params: [] }));
      });
      ws.addEventListener('message', (event) => {
        if (stopped) return;
        try {
          const msg = JSON.parse(String(event.data)) as {
            method?: string;
            params?: { result?: { number?: string } };
          };
          if (msg.method === 'chain_newHead' && msg.params?.result?.number) {
            const height = parseInt(msg.params.result.number, 16);
            if (Number.isFinite(height)) {
              void emitLatestFromRpc(height);
            }
          }
        } catch {
          /* ignore malformed WS frames */
        }
      });
      ws.addEventListener('close', () => {
        ws = null;
        if (!stopped) {
          startFallbackPoll();
          reconnectTimer = setTimeout(connectWs, 3000);
          reconnectTimer.unref();
        }
      });
      ws.addEventListener('error', () => {
        try { ws?.close(); } catch { /* ignore */ }
      });
    } catch {
      startFallbackPoll();
    }
  };

  const stop = () => {
    stopped = true;
    stopFallbackPoll();
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (ws) {
      try { ws.close(); } catch { /* ignore */ }
      ws = null;
    }
    if (chainWatcherStop === stop) {
      chainWatcherStop = null;
      chainWatcherUrl = null;
    }
  };

  chainWatcherStop = stop;
  connectWs();
}

export function publishDeploymentEvent(deploymentId: string, eventType: string, data: unknown): void {
  const subs = subscribers.get(deploymentId);
  if (!subs || subs.size === 0) return;
  const frame = `event: ${eventType}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const sub of subs) {
    try {
      sub.res.write(frame);
    } catch {
      subs.delete(sub);
    }
  }
}

export function subscribeDeploymentStream(
  req: IncomingMessage,
  res: ServerResponse,
  deploymentId: string,
  readyPayload: unknown,
  closeImmediately = false
): void {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  const readyFrame = `event: ready\ndata: ${JSON.stringify(readyPayload)}\n\n`;
  const hasLiveSocket = Boolean((res as unknown as { socket?: unknown }).socket);
  if (closeImmediately || !hasLiveSocket || typeof res.write !== 'function') {
    if (typeof res.write === 'function') {
      res.write(readyFrame);
      res.end();
    } else {
      res.end(readyFrame);
    }
    return;
  }
  res.write(readyFrame);

  const sub: SseSubscriber = { id: nanoid(8), res };
  let set = subscribers.get(deploymentId);
  if (!set) {
    set = new Set();
    subscribers.set(deploymentId, set);
  }
  set.add(sub);

  const heartbeat = setInterval(() => {
    try {
      res.write(': heartbeat\n\n');
    } catch {
      clearInterval(heartbeat);
      set?.delete(sub);
    }
  }, 15_000);
  heartbeat.unref();

  req.on('close', () => {
    clearInterval(heartbeat);
    set?.delete(sub);
    if (deploymentId === 'explorer-global' && (!set || set.size === 0) && chainWatcherStop) {
      chainWatcherStop();
      chainWatcherStop = null;
    }
  });
}

export async function deliverSignedWebhooks(
  opts: {
    store: ApisStore;
    mode: CeruleaMode;
    egressAllowList: string[];
  },
  deploymentId: string,
  eventType: string,
  payload: unknown
): Promise<Array<{ webhookId: string; statusCode: number; ok: boolean }>> {
  const hooks = await opts.store.listWebhooks(deploymentId);
  const results: Array<{ webhookId: string; statusCode: number; ok: boolean }> = [];
  const bodyStr = JSON.stringify({ eventType, deploymentId, timestamp: new Date().toISOString(), data: payload });

  for (const wh of hooks) {
    let statusCode = 0;
    let ok = false;
    try {
      await validateOutboundTarget(wh.targetUrl, opts.mode, opts.egressAllowList);
      const signingKey = (wh as { secretHash?: string }).secretHash || wh.id;
      const signature = crypto.createHmac('sha256', signingKey).update(bodyStr).digest('hex');
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const resp = await fetch(wh.targetUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Cerulea-Event': eventType,
              'X-Cerulea-Signature': `sha256=${signature}`,
            },
            body: bodyStr,
            redirect: 'manual',
            signal: AbortSignal.timeout(5_000),
          });
          statusCode = resp.status;
          ok = resp.ok;
          if (ok || statusCode < 500) break;
        } catch {
          statusCode = 502;
          ok = false;
        }
      }
    } catch {
      statusCode = 403;
      ok = false;
    }

    await opts.store.recordWebhookDelivery({
      id: `whd_${nanoid(12)}`,
      webhookId: wh.id,
      deploymentId,
      eventType,
      statusCode,
      ok,
    });
    results.push({ webhookId: wh.id, statusCode, ok });
  }
  return results;
}
