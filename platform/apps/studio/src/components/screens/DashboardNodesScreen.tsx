'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { EmptyState, ErrorBanner, LoadingState, StatusBadge, statusTone } from './SharedStates';
import { extractArray, fetchJson } from './api';
import { useLiveChainStream } from './useLiveChainStream';

interface LiveNodeRow {
  id: string;
  name?: string;
  chain?: string;
  network?: string;
  deploymentId?: string | null;
  rpcUrl?: string;
  role?: string;
  status?: string;
  peers?: number;
  peerCount?: number;
  blockHeight?: number;
  finalizedHeight?: number;
  bestHeight?: number;
  version?: string;
  isSyncing?: boolean;
}

export function DashboardNodesScreen({ title = 'Validator Nodes' }: { title?: string }) {
  const [rows, setRows] = useState<LiveNodeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    const res = await fetchJson<unknown>('/api/explorer/nodes');
    if (!res.ok) {
      setError(res.error || 'Could not load node telemetry from Cerulea APIs.');
      setRows([]);
    } else {
      setRows(extractArray<LiveNodeRow>(res.data, ['nodes', 'items', 'data']));
    }
    if (!silent) setLoading(false);
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  const { connected } = useLiveChainStream(() => {
    void load(true);
  });

  const activeCount = rows.filter((n) => ['running', 'connected', 'active', 'online'].includes((n.status || '').toLowerCase())).length;
  const degradedCount = rows.length - activeCount;
  const totalPeers = rows.reduce((sum, n) => sum + (n.peers ?? n.peerCount ?? 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="cs-between">
        <h1 className="st-h1">{title}</h1>
        <div className="cs-row">
          <StatusBadge label={connected ? 'Live' : 'Disconnected'} tone={connected ? 'success' : 'neutral'} />
          <button type="button" className="st-btn-outline" onClick={() => void load(false)}>Refresh</button>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={() => void load(false)} /> : null}

      <section className="st-grid-4">
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Total Nodes</span>
          <span className="st-h2 tabular-nums">{rows.length}</span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Active</span>
          <span className="st-h2 tabular-nums" style={{ color: 'var(--success-dark)' }}>{activeCount}</span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Syncing / Down</span>
          <span className="st-h2 tabular-nums" style={{ color: degradedCount > 0 ? 'var(--secondary-dark)' : 'var(--on-surface)' }}>
            {degradedCount}
          </span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Connected Peers</span>
          <span className="st-h2 tabular-nums">{totalPeers}</span>
        </div>
      </section>

      {loading ? (
        <LoadingState />
      ) : rows.length === 0 ? (
        <EmptyState icon="dns" title="No live nodes reported" description="Verify that cerulea-node and Cerulea APIs are reachable." />
      ) : (
        <section className="cs-table-wrap">
          <table className="cs-table">
            <thead>
              <tr>
                <th>Network / Chain</th>
                <th>Node ID</th>
                <th>RPC</th>
                <th>Role</th>
                <th>Version</th>
                <th>Peers</th>
                <th>Best Block</th>
                <th>Finalized</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((n) => {
                const best = n.bestHeight ?? n.blockHeight;
                const finalized = n.finalizedHeight;
                return (
                  <tr key={n.id}>
                    <td style={{ fontWeight: 600 }}>{n.network || n.chain || '-'}</td>
                    <td className="font-mono" title={n.id}>{n.name || n.id}</td>
                    <td className="font-mono" style={{ fontSize: 12 }}>{n.rpcUrl || '-'}</td>
                    <td>{n.role || '-'}</td>
                    <td className="font-mono">{n.version || '-'}</td>
                    <td className="tabular-nums">{n.peers ?? n.peerCount ?? '-'}</td>
                    <td className="font-mono tabular-nums">{best !== undefined ? `#${best}` : '-'}</td>
                    <td className="font-mono tabular-nums">{finalized !== undefined ? `#${finalized}` : '-'}</td>
                    <td><StatusBadge label={n.status || '-'} tone={statusTone(n.status)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
