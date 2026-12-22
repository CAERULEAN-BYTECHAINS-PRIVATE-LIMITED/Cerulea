'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { EmptyState, ErrorBanner, LoadingState, StatusBadge, statusTone } from './SharedStates';
import { extractArray, fetchJson, formatDate, formatShortHash } from './api';
import type { DeploymentSummary } from './types';

export function AdminDeploymentsOpsScreen({ title = 'Active Deployments (7-Stage Pipeline)' }: { title?: string }) {
  const [rows, setRows] = useState<DeploymentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchJson<unknown>('/api/deployments');
    if (!res.ok) {
      setError(res.error || 'Could not load deployments.');
      setRows([]);
    } else {
      setRows(extractArray<DeploymentSummary>(res.data, ['deployments', 'items', 'data']));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="cs-between">
        <h1 className="st-h1" style={{ color: '#CDE5FF' }}>{title}</h1>
        <button type="button" className="st-btn-outline" onClick={load}>Refresh</button>
      </div>

      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      {loading ? (
        <LoadingState />
      ) : rows.length === 0 ? (
        <EmptyState icon="rocket_launch" title="No active deployments found" />
      ) : (
        <section className="st-grid-2" style={{ gap: 18 }}>
          {rows.map((d) => (
            <article key={d.id} className="st-card" style={{ gap: 8 }}>
              <div className="cs-between">
                <span className="font-mono" style={{ fontSize: 13, fontWeight: 600 }}>{d.id}</span>
                <StatusBadge label={d.stage || d.status || '-'} tone={statusTone(d.status)} />
              </div>
              <p className="cs-help">
                Project: {d.projectName || d.projectId || '-'} | Hash: {formatShortHash(d.blueprintHash)} | {formatDate(d.updatedAt || d.createdAt)}
              </p>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
