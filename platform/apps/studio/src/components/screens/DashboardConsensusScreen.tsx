'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { EmptyState, ErrorBanner, LoadingState, StatusBadge } from './SharedStates';
import { extractArray, fetchJson } from './api';
import { useLiveChainStream } from './useLiveChainStream';

interface ConsensusWeightRow {
  account: string;
  weight: number;
}

interface ConsensusPayload {
  consensus?: {
    bestHeight?: number;
    finalizedHeight?: number;
    finalizedHash?: string;
    currentEpoch?: number;
    currentRound?: number;
    validatorSetId?: number;
    accumulatedWeight?: string;
    profile?: Record<string, unknown>;
    slotCommittee?: unknown;
    validatorWeights?: ConsensusWeightRow[];
  };
}

interface ManifestThreshold {
  className: string;
  thresholdPct: number;
}

interface DeploymentLike {
  id?: string;
  status?: string;
  consensusProfile?: string;
  manifest?: {
    consensus?: {
      profile?: string;
      thresholds?: Record<string, number>;
    };
  };
  consensus?: {
    profile?: string;
    thresholds?: Record<string, number>;
  };
}

function shortAccount(val: string): string {
  if (val.length <= 18) return val;
  return `${val.slice(0, 10)}...${val.slice(-8)}`;
}

export function DashboardConsensusScreen() {
  const [data, setData] = useState<ConsensusPayload['consensus']>(undefined);
  const [activeProfile, setActiveProfile] = useState<string | null>(null);
  const [thresholds, setThresholds] = useState<ManifestThreshold[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    const [consRes, depRes] = await Promise.all([
      fetchJson<ConsensusPayload>('/api/explorer/consensus'),
      fetchJson<unknown>('/api/deployments'),
    ]);

    if (!consRes.ok) {
      setError(consRes.error || 'Could not load consensus telemetry from Cerulea APIs.');
      setData(undefined);
    } else {
      setData(consRes.data?.consensus);
    }

    const nodeProfile = consRes.data?.consensus?.profile;
    const nodeThresholds =
      nodeProfile && typeof nodeProfile.thresholds === 'object' && nodeProfile.thresholds
        ? (nodeProfile.thresholds as Record<string, number>)
        : undefined;

    if (depRes.ok) {
      const deps = extractArray<DeploymentLike>(depRes.data, ['deployments', 'items', 'data']);
      const primary = deps.find((d) => ['active', 'live', 'deployed', 'running'].includes((d.status || '').toLowerCase())) ?? deps[0];
      const profile =
        primary?.manifest?.consensus?.profile ??
        primary?.consensus?.profile ??
        primary?.consensusProfile ??
        (typeof nodeProfile?.name === 'string' ? nodeProfile.name : null);
      setActiveProfile(profile);

      const rawThresholds =
        primary?.manifest?.consensus?.thresholds ??
        primary?.consensus?.thresholds ??
        nodeThresholds;
      if (rawThresholds && typeof rawThresholds === 'object') {
        const list = Object.entries(rawThresholds)
          .filter(([, val]) => typeof val === 'number' && Number.isFinite(val))
          .map(([className, thresholdPct]) => ({ className, thresholdPct }));
        setThresholds(list);
      } else {
        setThresholds([]);
      }
    } else {
      setActiveProfile(typeof nodeProfile?.name === 'string' ? nodeProfile.name : null);
      if (nodeThresholds) {
        setThresholds(
          Object.entries(nodeThresholds)
            .filter(([, val]) => typeof val === 'number' && Number.isFinite(val))
            .map(([className, thresholdPct]) => ({ className, thresholdPct })),
        );
      } else {
        setThresholds([]);
      }
    }

    if (!silent) setLoading(false);
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  const { connected } = useLiveChainStream(() => {
    void load(true);
  });

  const weights = data?.validatorWeights ?? [];
  const totalWeight = weights.reduce((sum, w) => sum + (Number.isFinite(w.weight) ? w.weight : 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="cs-between">
        <div>
          <span className="st-eyebrow">COMMIT & FINALITY</span>
          <h1 className="st-h1">Consensus & Finality</h1>
        </div>
        <div className="cs-row">
          <StatusBadge label={connected ? 'Live' : 'Disconnected'} tone={connected ? 'success' : 'neutral'} />
          <button type="button" className="st-btn-outline" onClick={() => void load(false)}>Refresh</button>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={() => void load(false)} /> : null}

      <section className="st-grid-4">
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Best Block</span>
          <span className="st-h2 tabular-nums">
            {typeof data?.bestHeight === 'number' ? `#${data.bestHeight}` : '-'}
          </span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Finalized Block</span>
          <span className="st-h2 tabular-nums" style={{ color: 'var(--success-dark)' }}>
            {typeof data?.finalizedHeight === 'number' ? `#${data.finalizedHeight}` : '-'}
          </span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Current Round</span>
          <span className="st-h2 tabular-nums">
            {typeof data?.currentRound === 'number' ? data.currentRound : '-'}
          </span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Current Epoch</span>
          <span className="st-h2 tabular-nums">
            {typeof data?.currentEpoch === 'number' ? data.currentEpoch : '-'}
          </span>
        </div>
      </section>

      {loading ? (
        <LoadingState />
      ) : !data ? (
        <EmptyState
          icon="how_to_vote"
          title="No consensus state reported"
          description="Verify that cerulea-node is running with --enable-cerulea-extensions so commit and finality RPCs are exposed."
        />
      ) : (
        <>
          <section className="st-card" style={{ gap: 12 }}>
            <h2 className="st-title-lg" style={{ fontSize: 16 }}>Finality State</h2>
            <div className="st-grid-4" style={{ gap: 12 }}>
              <div className="st-card-inner" style={{ gap: 4 }}>
                <span className="cs-help">Active Profile</span>
                <span style={{ fontSize: 13, fontWeight: 600 }}>
                  {activeProfile || '-'}
                </span>
              </div>
              <div className="st-card-inner" style={{ gap: 4 }}>
                <span className="cs-help">Finalized Hash</span>
                <span className="font-mono cs-truncate" style={{ fontSize: 12 }} title={data.finalizedHash}>
                  {data.finalizedHash || '-'}
                </span>
              </div>
              <div className="st-card-inner" style={{ gap: 4 }}>
                <span className="cs-help">Validator Set ID</span>
                <span className="font-mono tabular-nums" style={{ fontSize: 13, fontWeight: 600 }}>
                  {typeof data.validatorSetId === 'number' ? data.validatorSetId : '-'}
                </span>
              </div>
              <div className="st-card-inner" style={{ gap: 4 }}>
                <span className="cs-help">Accumulated Weight</span>
                <span className="font-mono tabular-nums" style={{ fontSize: 13, fontWeight: 600 }}>
                  {data.accumulatedWeight ?? '-'}
                </span>
              </div>
            </div>
          </section>

          <section className="st-card" style={{ gap: 12 }}>
            <h2 className="st-title-lg" style={{ fontSize: 16 }}>Installed Manifest Commit Thresholds</h2>
            {thresholds.length === 0 ? (
              <p className="cs-help">
                No installed manifest thresholds reported for this chain. Deploy a Blueprint to view per-class commit thresholds.
              </p>
            ) : (
              <div className="st-grid-4" style={{ gap: 12 }}>
                {thresholds.map((item) => (
                  <div key={item.className} className="st-card-inner" style={{ gap: 4 }}>
                    <span className="cs-help" style={{ textTransform: 'capitalize' }}>{item.className}</span>
                    <span className="st-h2 tabular-nums" style={{ fontSize: 20 }}>{item.thresholdPct}%</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="st-card" style={{ gap: 12 }}>
            <div className="cs-between">
              <h2 className="st-title-lg" style={{ fontSize: 16 }}>Authoring Slot Committee (Read-Only)</h2>
              <StatusBadge label="Read-Only Telemetry" tone="neutral" />
            </div>
            {!data.slotCommittee ? (
              <p className="cs-help">No slot committee reported by the node for the current block.</p>
            ) : Array.isArray(data.slotCommittee) ? (
              <div className="cs-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                {data.slotCommittee.map((member, idx) => {
                  const label = typeof member === 'string'
                    ? shortAccount(member)
                    : typeof member === 'object' && member && 'account' in member
                      ? shortAccount(String((member as { account: unknown }).account))
                      : JSON.stringify(member);
                  return (
                    <span key={idx} className="st-chip font-mono" style={{ fontSize: 12 }}>
                      Rank {idx + 1}: {label}
                    </span>
                  );
                })}
              </div>
            ) : (
              <pre className="font-mono" style={{ fontSize: 12, margin: 0, overflowX: 'auto' }}>
                {JSON.stringify(data.slotCommittee, null, 2)}
              </pre>
            )}
            <p className="cs-help">
              Policy amendments are strictly authority-gated on-chain under the Amendment policy quorum and delay window. Inspect governance rules under Governance.
            </p>
          </section>

          <section className="cs-table-wrap">
            <table className="cs-table">
              <thead>
                <tr>
                  <th>Validator Account</th>
                  <th>Voting Weight</th>
                  <th>Share</th>
                </tr>
              </thead>
              <tbody>
                {weights.length === 0 ? (
                  <tr>
                    <td colSpan={3} style={{ textAlign: 'center', color: 'var(--on-surface-variant)' }}>
                      No validator voting weights reported.
                    </td>
                  </tr>
                ) : (
                  weights.map((row) => (
                    <tr key={row.account}>
                      <td className="font-mono" title={row.account}>{shortAccount(row.account)}</td>
                      <td className="font-mono tabular-nums">{row.weight}</td>
                      <td className="tabular-nums">
                        {totalWeight > 0 ? `${((row.weight / totalWeight) * 100).toFixed(2)}%` : '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
