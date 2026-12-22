'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { EmptyState, ErrorBanner, LoadingState, StatusBadge, statusTone } from './SharedStates';
import { extractArray, fetchJson } from './api';
import type { IntegrationRecord } from './types';

export function DashboardIntegrationsScreen() {
  const [rows, setRows] = useState<IntegrationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchJson<unknown>('/api/integrations');
    if (!res.ok) {
      setError(res.error || 'Could not load connected integrations.');
      setRows([]);
    } else {
      setRows(extractArray<IntegrationRecord>(res.data, ['providers', 'integrations', 'items', 'data']));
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
          <h1 className="st-h1">Connected Integrations ({rows.length})</h1>
          <p className="cs-help">Manage driver switches, published surface endpoints, and webhook verification.</p>
        </div>
        <button type="button" className="st-btn-outline" onClick={load}>Refresh</button>
      </div>

      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      {loading ? (
        <LoadingState />
      ) : rows.length === 0 ? (
        <EmptyState icon="extension" title="No integrations returned" description="Enable providers from Studio Step 5 or Cerulea APIs." />
      ) : (
        <section className="st-grid-2" style={{ gap: 18 }}>
          {rows.map((i) => (
            <article key={i.id} className="st-card" style={{ gap: 12 }}>
              <div className="cs-between">
                <h2 className="st-title-lg" style={{ fontSize: 16 }}>{i.name}</h2>
                <StatusBadge label={i.status || '-'} tone={statusTone(i.status)} />
              </div>
              <div className="st-card-inner font-mono" style={{ fontSize: 12 }}>
                {i.endpoint || i.provider || i.category || i.id}
              </div>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
