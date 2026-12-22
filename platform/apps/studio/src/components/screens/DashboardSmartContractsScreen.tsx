'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { EmptyState, ErrorBanner, LoadingState, StatusBadge, statusTone } from './SharedStates';
import { extractArray, fetchJson, formatDate, formatShortHash } from './api';

interface ContractItem {
  id: string;
  name?: string;
  deploymentId?: string;
  controlPlaneDeploymentId?: string;
  txHash?: string | null;
  blueprintHash?: string;
  hash?: string;
  address?: string;
  substrate?: string;
  status?: string;
  artefacts?: {
    collections?: string[];
    actions?: string[];
    codeHash?: string;
  };
  updatedAt?: string;
}

export function DashboardSmartContractsScreen() {
  const [rows, setRows] = useState<ContractItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchJson<unknown>('/api/contracts');
    if (!res.ok) {
      setError(res.error || 'Could not load deployed smart contracts.');
      setRows([]);
    } else {
      setRows(extractArray<ContractItem>(res.data, ['contracts', 'items', 'data']));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="cs-between">
        <div>
          <span className="st-eyebrow">ON-CHAIN ARTEFACTS</span>
          <h1 className="st-h1">Deployed Smart Contracts</h1>
        </div>
        <button type="button" className="st-btn-outline" onClick={() => void load()}>Refresh</button>
      </div>

      {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

      {loading ? (
        <LoadingState />
      ) : rows.length === 0 ? (
        <EmptyState icon="contract" title="No deployed contracts yet" description="Compile and deploy a contract or Blueprint from Studio." />
      ) : (
        <section className="st-grid-2" style={{ gap: 18 }}>
          {rows.map((c) => {
            const depId = c.deploymentId || c.address;
            const bpHash = c.blueprintHash || c.hash;
            const colCount = Array.isArray(c.artefacts?.collections) ? c.artefacts!.collections.length : undefined;
            const actCount = Array.isArray(c.artefacts?.actions) ? c.artefacts!.actions.length : undefined;
            return (
              <article key={c.id} className="st-card" style={{ gap: 12 }}>
                <div className="cs-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--primary)' }}>
                    {c.name || c.id}
                  </span>
                  <div className="cs-row" style={{ gap: 8 }}>
                    {c.status ? <StatusBadge label={c.status} tone={statusTone(c.status)} /> : null}
                    <span className="st-status-pill" style={{ background: '#145D00', color: '#FFFFFF', textTransform: 'uppercase' }}>
                      {c.substrate || '-'}
                    </span>
                  </div>
                </div>

                <div className="cs-kv-list">
                  <div className="cs-kv-row">
                    <span className="cs-kv-key">On-Chain Deployment</span>
                    <span className="cs-kv-val font-mono" title={depId}>{formatShortHash(depId)}</span>
                  </div>
                  <div className="cs-kv-row">
                    <span className="cs-kv-key">Finalized Tx Hash</span>
                    <span className="cs-kv-val font-mono" title={c.txHash || undefined}>
                      {c.txHash ? (
                        <a
                          href={`/explorer/transactions/${encodeURIComponent(c.txHash)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: 'var(--primary)', fontWeight: 600, textDecoration: 'none' }}
                        >
                          {formatShortHash(c.txHash)}
                        </a>
                      ) : (
                        '-'
                      )}
                    </span>
                  </div>
                  <div className="cs-kv-row">
                    <span className="cs-kv-key">Blueprint Hash</span>
                    <span className="cs-kv-val font-mono" title={bpHash}>{formatShortHash(bpHash)}</span>
                  </div>
                  <div className="cs-kv-row">
                    <span className="cs-kv-key">Collections / Actions</span>
                    <span className="cs-kv-val tabular-nums">
                      {colCount !== undefined ? colCount : '-'} / {actCount !== undefined ? actCount : '-'}
                    </span>
                  </div>
                  <div className="cs-kv-row">
                    <span className="cs-kv-key">Updated</span>
                    <span className="cs-kv-val tabular-nums">{formatDate(c.updatedAt)}</span>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
