'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { EmptyState, ErrorBanner, LoadingState, StatusBadge, statusTone } from './SharedStates';
import { extractArray, fetchJson } from './api';
import { useLiveChainStream } from './useLiveChainStream';
import type { NetworkSummary } from './types';

export function DashboardNetworksScreen() {
  const [rows, setRows] = useState<NetworkSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    const res = await fetchJson<unknown>('/api/dashboard/networks');
    if (!res.ok) {
      setError(res.error || 'Could not load networks.');
      setRows([]);
    } else {
      setRows(extractArray<NetworkSummary>(res.data, ['networks', 'items', 'data']));
    }
    if (!silent) setLoading(false);
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  const { connected } = useLiveChainStream(() => {
    void load(true);
  });

  const healthyStatuses = ['running', 'live', 'active', 'healthy'];
  const liveCount = rows.filter((r) => healthyStatuses.includes((r.status || '').toLowerCase())).length;
  const reportingChains = rows.filter(
    (r) => typeof r.blockHeight === 'number' || typeof r.finalizedHeight === 'number' || typeof r.validatorCount === 'number'
  );
  const healthyChains = reportingChains.filter((r) =>
    healthyStatuses.includes((r.status || '').toLowerCase())
  ).length;
  const consensusHealthPct =
    reportingChains.length > 0 ? Math.round((healthyChains / reportingChains.length) * 100) : null;
  const highestBlock = rows.reduce<number | undefined>((max, r) => {
    const h = r.finalizedHeight ?? r.blockHeight;
    if (typeof h !== 'number') return max;
    return max === undefined ? h : Math.max(max, h);
  }, undefined);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="cs-between">
        <div>
          <span className="st-eyebrow">FLEET MANAGEMENT</span>
          <h1 className="st-h1">Networks</h1>
        </div>
        <div className="cs-row">
          <StatusBadge label={connected ? 'Live' : 'Disconnected'} tone={connected ? 'success' : 'neutral'} />
          <button type="button" className="st-btn-outline" onClick={() => void load(false)}>Refresh</button>
          <Link href="/" className="st-btn-primary">Deploy New Network</Link>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={() => void load(false)} /> : null}

      <section className="st-grid-4">
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Live Networks</span>
          <span className="st-h2 tabular-nums" style={{ color: 'var(--success-dark)' }}>{liveCount}</span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Total Networks</span>
          <span className="st-h2 tabular-nums">{rows.length}</span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Latest Block</span>
          <span className="st-h2 tabular-nums">{highestBlock !== undefined ? `#${highestBlock}` : '-'}</span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Consensus Health</span>
          <span
            className="st-h2 tabular-nums"
            style={{
              color:
                consensusHealthPct === null
                  ? 'var(--on-surface)'
                  : consensusHealthPct >= 80
                    ? 'var(--success-dark)'
                    : 'var(--error, #b3261e)',
            }}
          >
            {consensusHealthPct !== null ? `${consensusHealthPct}%` : '-'}
          </span>
          {reportingChains.length > 0 ? (
            <span className="cs-help" style={{ fontSize: 11 }}>
              {healthyChains} of {reportingChains.length} active chain{reportingChains.length === 1 ? '' : 's'}
            </span>
          ) : null}
        </div>
      </section>

      {loading ? (
        <LoadingState />
      ) : rows.length === 0 ? (
        <EmptyState icon="hub" title="No networks active" description="Start cerulea-node or deploy a Blueprint in Studio to see networks." />
      ) : (
        <section className="cs-table-wrap">
          <table className="cs-table">
            <thead>
              <tr>
                <th>Network</th>
                <th>Role / Division</th>
                <th>Block Height</th>
                <th>Finalized</th>
                <th>Validators</th>
                <th>Status</th>
                <th>Explorer</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((n) => (
                <tr key={n.id}>
                  <td style={{ fontWeight: 600 }}>{n.name}</td>
                  <td>{n.division || '-'}</td>
                  <td className="font-mono tabular-nums">{n.blockHeight !== undefined ? `#${n.blockHeight}` : '-'}</td>
                  <td className="font-mono tabular-nums">{n.finalizedHeight !== undefined ? `#${n.finalizedHeight}` : '-'}</td>
                  <td className="tabular-nums">{n.validatorCount ?? '-'}</td>
                  <td><StatusBadge label={n.status || 'unknown'} tone={statusTone(n.status)} /></td>
                  <td>
                    <Link
                      href={n.id.startsWith('dep_') ? `/explorer?deploymentId=${encodeURIComponent(n.id)}` : '/explorer'}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'var(--primary)', fontWeight: 600, fontSize: 12, textDecoration: 'none' }}
                    >
                      View in Explorer
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
