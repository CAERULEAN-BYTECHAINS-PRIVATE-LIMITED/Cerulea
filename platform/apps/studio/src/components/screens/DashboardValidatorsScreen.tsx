'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { EmptyState, ErrorBanner, LoadingState, StatusBadge } from './SharedStates';
import { extractArray, fetchJson } from './api';
import { useLiveChainStream } from './useLiveChainStream';

interface ValidatorRow {
  id: string;
  identity?: string;
  deploymentId?: string;
  network?: string;
  rpcUrl?: string;
  standing?: number;
  epochWeight?: string | null;
  breakdown?: {
    service?: number;
    performance?: number;
    custody?: number;
    sampling?: number;
  };
  uptimePct?: number;
  authoredBlocks?: number;
  missedSlots?: number;
  participationPct?: number;
  custodyChallenges?: {
    answered?: number;
    missed?: number;
    faults?: number;
    history?: Array<Record<string, unknown>>;
  };
  penalties?: number;
  active?: boolean;
}

function shortIdentity(val?: string): string {
  if (!val) return '-';
  if (val.length <= 18) return val;
  return `${val.slice(0, 10)}...${val.slice(-8)}`;
}

export function DashboardValidatorsScreen() {
  const [rows, setRows] = useState<ValidatorRow[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    const res = await fetchJson<unknown>('/api/explorer/validators');
    if (!res.ok) {
      setError(res.error || 'Could not load validator details from Cerulea APIs.');
      setRows([]);
    } else {
      setRows(extractArray<ValidatorRow>(res.data, ['items', 'validators', 'data']));
    }
    if (!silent) setLoading(false);
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  const { connected } = useLiveChainStream(() => {
    void load(true);
  });

  const activeCount = rows.filter((v) => v.active === true).length;
  const standingValues = rows.map((v) => v.standing).filter((n): n is number => typeof n === 'number');
  const avgStanding =
    standingValues.length > 0
      ? (standingValues.reduce((sum, n) => sum + n, 0) / standingValues.length).toFixed(1)
      : '-';
  const totalAuthored = rows.reduce(
    (sum, v) => sum + (typeof v.authoredBlocks === 'number' ? v.authoredBlocks : 0),
    0,
  );
  const hasAuthored = rows.some((v) => typeof v.authoredBlocks === 'number');
  const totalCustodyAns = rows.reduce(
    (sum, v) => sum + (typeof v.custodyChallenges?.answered === 'number' ? v.custodyChallenges.answered : 0),
    0,
  );
  const totalCustodyMiss = rows.reduce(
    (sum, v) => sum + (typeof v.custodyChallenges?.missed === 'number' ? v.custodyChallenges.missed : 0),
    0,
  );
  const hasCustody = rows.some(
    (v) => typeof v.custodyChallenges?.answered === 'number' || typeof v.custodyChallenges?.missed === 'number',
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="cs-between">
        <div>
          <span className="st-eyebrow">CONSENSUS & ASSURANCE</span>
          <h1 className="st-h1">Validators</h1>
        </div>
        <div className="cs-row">
          <StatusBadge label={connected ? 'Live' : 'Disconnected'} tone={connected ? 'success' : 'neutral'} />
          <button type="button" className="st-btn-outline" onClick={() => void load(false)}>Refresh</button>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={() => void load(false)} /> : null}

      <section className="st-grid-4">
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Active Validators</span>
          <span className="st-h2 tabular-nums" style={{ color: activeCount > 0 ? 'var(--success-dark)' : 'var(--on-surface)' }}>
            {rows.length > 0 ? activeCount : '-'}
          </span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Avg Trust Score</span>
          <span className="st-h2 tabular-nums">{avgStanding}</span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Blocks Authored</span>
          <span className="st-h2 tabular-nums">{hasAuthored ? totalAuthored : '-'}</span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Custody (Ans / Miss)</span>
          <span className="st-h2 tabular-nums">{hasCustody ? `${totalCustodyAns} / ${totalCustodyMiss}` : '-'}</span>
        </div>
      </section>

      {loading ? (
        <LoadingState />
      ) : rows.length === 0 ? (
        <EmptyState
          icon="verified_user"
          title="No validators reported"
          description="Verify that cerulea-node is running with --enable-cerulea-extensions so validator trust and custody metrics are exposed."
        />
      ) : (
        <section className="cs-table-wrap">
          <table className="cs-table">
            <thead>
              <tr>
                <th>Network / Chain</th>
                <th>Validator Account</th>
                <th>Trust Score</th>
                <th>Breakdown (S / P / C)</th>
                <th>Epoch Weight</th>
                <th>Authored / Missed</th>
                <th>Participation</th>
                <th>Uptime</th>
                <th>Custody</th>
                <th>Eligibility</th>
                <th>Penalties</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((v) => {
                const svc = v.breakdown?.service;
                const perf = v.breakdown?.performance;
                const cust = v.breakdown?.custody;
                const hasBreakdown = svc !== undefined || perf !== undefined || cust !== undefined;
                const ans = v.custodyChallenges?.answered;
                const miss = v.custodyChallenges?.missed;
                const faults = v.custodyChallenges?.faults;
                const history = Array.isArray(v.custodyChallenges?.history) ? v.custodyChallenges!.history! : [];
                const statusLabel = typeof v.active === 'boolean' ? (v.active ? 'active' : 'inactive') : '-';
                const statusTone = v.active === true ? 'success' : v.active === false ? 'warning' : 'neutral';
                const eligibilityLabel =
                  typeof v.active === 'boolean'
                    ? v.active && (typeof v.penalties !== 'number' || v.penalties === 0)
                      ? 'eligible'
                      : 'review'
                    : '-';
                const eligibilityTone = eligibilityLabel === 'eligible' ? 'success' : eligibilityLabel === 'review' ? 'warning' : 'neutral';
                const isExpanded = expandedId === v.id;

                return (
                  <React.Fragment key={v.id}>
                    <tr>
                      <td style={{ fontWeight: 600 }} title={v.rpcUrl}>{v.network || v.deploymentId || '-'}</td>
                      <td className="font-mono" title={v.identity}>{shortIdentity(v.identity)}</td>
                      <td className="tabular-nums" style={{ fontWeight: 600 }}>
                        {typeof v.standing === 'number' ? v.standing : '-'}
                      </td>
                      <td className="font-mono tabular-nums" style={{ fontSize: 12 }}>
                        {hasBreakdown ? `${svc ?? '-'} / ${perf ?? '-'} / ${cust ?? '-'}` : '-'}
                      </td>
                      <td className="font-mono tabular-nums">{v.epochWeight ?? '-'}</td>
                      <td className="tabular-nums">
                        {typeof v.authoredBlocks === 'number' || typeof v.missedSlots === 'number'
                          ? `${v.authoredBlocks ?? '-'} / ${v.missedSlots ?? '-'}`
                          : '-'}
                      </td>
                      <td className="tabular-nums">
                        {typeof v.participationPct === 'number' ? `${v.participationPct}%` : '-'}
                      </td>
                      <td className="tabular-nums">
                        {typeof v.uptimePct === 'number'
                          ? `${v.uptimePct > 100 ? (v.uptimePct / 100).toFixed(2) : v.uptimePct}%`
                          : '-'}
                      </td>
                      <td className="tabular-nums" title="Answered / Missed / Faults">
                        <div className="cs-row" style={{ gap: 6 }}>
                          <span>
                            {ans !== undefined || miss !== undefined || faults !== undefined
                              ? `${ans ?? '-'} / ${miss ?? '-'} / ${faults ?? '-'}`
                              : '-'}
                          </span>
                          {history.length > 0 ? (
                            <button
                              type="button"
                              className="st-btn-outline"
                              style={{ padding: '2px 6px', fontSize: 11 }}
                              onClick={() => setExpandedId(isExpanded ? null : v.id)}
                            >
                              {isExpanded ? 'Hide' : `History (${history.length})`}
                            </button>
                          ) : null}
                        </div>
                      </td>
                      <td><StatusBadge label={eligibilityLabel} tone={eligibilityTone} /></td>
                      <td className="tabular-nums">{typeof v.penalties === 'number' ? v.penalties : '-'}</td>
                      <td><StatusBadge label={statusLabel} tone={statusTone} /></td>
                    </tr>
                    {isExpanded ? (
                      <tr>
                        <td colSpan={12} style={{ background: 'var(--surface-container-low)', padding: 12 }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <span className="cs-help" style={{ fontWeight: 600 }}>
                              Custody Challenge History ({history.length})
                            </span>
                            <pre className="font-mono" style={{ fontSize: 11, margin: 0, overflowX: 'auto' }}>
                              {JSON.stringify(history, null, 2)}
                            </pre>
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
