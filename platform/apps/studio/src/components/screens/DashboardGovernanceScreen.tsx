'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { EmptyState, ErrorBanner, LoadingState, StatusBadge, statusTone } from './SharedStates';
import { extractArray, fetchJson, formatDate } from './api';
import { useLiveChainStream } from './useLiveChainStream';

interface GovernanceRow {
  id: string;
  name?: string;
  title?: string;
  class?: string;
  transactionClass?: string;
  quorumPct?: number;
  thresholdPercent?: number;
  quorum?: number | string;
  outcome?: string;
  status?: string;
  votes?: unknown[];
  executedChanges?: unknown[];
  updatedAt?: string;
}

export function DashboardGovernanceScreen({ title = 'Governance & Quorum Policies' }: { title?: string }) {
  const [rows, setRows] = useState<GovernanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    const res = await fetchJson<unknown>('/api/governance/policies');
    if (!res.ok) {
      setError(res.error || 'Could not load governance policies.');
      setRows([]);
    } else {
      setRows(extractArray<GovernanceRow>(res.data, ['policies', 'items', 'data']));
    }
    if (!silent) setLoading(false);
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  const { connected } = useLiveChainStream(() => {
    void load(true);
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="cs-between">
        <div>
          <h1 className="st-h1">{title}</h1>
          <p className="cs-help">Proposals, finality thresholds, and quorum rules from the live chain and deployments.</p>
        </div>
        <div className="cs-row">
          <StatusBadge label={connected ? 'Live' : 'Disconnected'} tone={connected ? 'success' : 'neutral'} />
          <button type="button" className="st-btn-outline" onClick={() => void load(false)}>Refresh</button>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={() => void load(false)} /> : null}

      {loading ? (
        <LoadingState />
      ) : rows.length === 0 ? (
        <EmptyState icon="gavel" title="No governance proposals or policies yet" description="Proposals and rulesets appear once submitted on-chain or installed by a deployment." />
      ) : (
        <section className="cs-table-wrap">
          <table className="cs-table">
            <thead>
              <tr>
                <th>Proposal / Policy</th>
                <th>Class</th>
                <th>Quorum</th>
                <th>Votes</th>
                <th>Outcome</th>
                <th>Status</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const q = p.quorumPct ?? p.thresholdPercent;
                return (
                  <tr key={p.id}>
                    <td style={{ fontWeight: 600 }}>{p.title || p.name || p.id}</td>
                    <td style={{ textTransform: 'capitalize' }}>{p.class || p.transactionClass || '-'}</td>
                    <td className="font-mono tabular-nums">{q !== undefined ? `${q}%` : p.quorum ?? '-'}</td>
                    <td className="tabular-nums">{Array.isArray(p.votes) ? p.votes.length : '-'}</td>
                    <td style={{ textTransform: 'capitalize' }}>{p.outcome || '-'}</td>
                    <td><StatusBadge label={p.status || '-'} tone={statusTone(p.status)} /></td>
                    <td className="tabular-nums">{formatDate(p.updatedAt)}</td>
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
