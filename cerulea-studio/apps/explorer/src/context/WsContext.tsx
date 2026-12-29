'use client';

import {
  createContext, useContext, useEffect, useState, ReactNode,
} from 'react';
import { SubstrateRpcClient } from '@/lib/rpc/client';
import { getApiBaseUrl, getRpcWsUrl, isDynamicChainSlug } from '@/lib/chains';
import type { ChainSlug, WsStatus } from '@cerulea/types';

interface WsContextValue {
  client: SubstrateRpcClient | null;
  status: WsStatus;
}

const WsContext = createContext<WsContextValue>({ client: null, status: 'disconnected' });

export function WsProvider({
  chain,
  children,
}: {
  chain: ChainSlug;
  children: ReactNode;
}) {
  const [status, setStatus] = useState<WsStatus>('connecting');
  const [client, setClient] = useState<SubstrateRpcClient | null>(null);

  useEffect(() => {
    let cancelled = false;
    let rpc: SubstrateRpcClient | null = null;

    const connectTo = (wsUrl: string) => {
      if (cancelled) return;
      if (!wsUrl) {
        setStatus('disconnected');
        return;
      }
      rpc = new SubstrateRpcClient(wsUrl, setStatus);
      setClient(rpc);
      rpc.connect();
    };

    if (isDynamicChainSlug(chain)) {
      // Strictly resolve the private chain's own RPC port — never leak public chain blocks.
      fetch(`${getApiBaseUrl()}/v1/chains/${encodeURIComponent(chain)}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((json: { chain?: { rpcUrl?: string } } | null) => {
          const httpOrWs = json?.chain?.rpcUrl?.trim() || '';
          const wsUrl = httpOrWs
            .replace(/^http:\/\//i, 'ws://')
            .replace(/^https:\/\//i, 'wss://');
          connectTo(wsUrl);
        })
        .catch(() => {
          if (!cancelled) setStatus('disconnected');
        });
    } else {
      connectTo(getRpcWsUrl(chain));
    }

    return () => {
      cancelled = true;
      rpc?.disconnect();
      setClient(null);
    };
  }, [chain]);

  return (
    <WsContext.Provider value={{ client, status }}>
      {children}
    </WsContext.Provider>
  );
}

export function useWs(): WsContextValue {
  return useContext(WsContext);
}
