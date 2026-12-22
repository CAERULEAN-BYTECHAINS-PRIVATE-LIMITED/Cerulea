'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Subscribes to the live Cerulea APIs SSE stream (/api/explorer/stream),
 * which is backed by the cerulea-node chain_subscribeNewHeads WebSocket.
 */
export function useLiveChainStream(onBlock: () => void): { connected: boolean } {
  const [connected, setConnected] = useState(false);
  const onBlockRef = useRef(onBlock);
  onBlockRef.current = onBlock;

  useEffect(() => {
    if (typeof EventSource === 'undefined') return undefined;
    const es = new EventSource('/api/explorer/stream');

    const handleReady = () => setConnected(true);
    const handleBlock = () => {
      setConnected(true);
      onBlockRef.current();
    };
    const handleError = () => setConnected(false);

    es.addEventListener('ready', handleReady);
    es.addEventListener('block', handleBlock);
    es.onerror = handleError;

    return () => {
      es.removeEventListener('ready', handleReady);
      es.removeEventListener('block', handleBlock);
      es.close();
      setConnected(false);
    };
  }, []);

  return { connected };
}
