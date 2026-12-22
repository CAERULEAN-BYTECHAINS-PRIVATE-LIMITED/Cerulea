'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ErrorBanner, LoadingState, StatusBadge, statusTone } from './SharedStates';
import { fetchJson } from './api';

interface AdminOverviewData {
  users?: number;
  projects?: number;
  deployments?: number;
  requests24h?: number;
  liveChains?: number;
  openTickets?: number;
  alerts?: Array<{ id: string; message: string; severity?: string }>;
}

export function AdminOverviewScreen() {
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchJson<AdminOverviewData>('/api/admin/overview');
    if (!res.ok) {
      setError(res.error || 'Could not load control-host overview.');
      setData(null);
    } else {
      setData(res.data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="cs-between">
        <h1 className="st-h1" style={{ color: '#CDE5FF' }}>Control-Host Overview</h1>
        <button type="button" className="st-btn-outline" onClick={load}>Refresh</button>
      </div>

      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 14 }}>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help">Active Users</span>
          <span className="st-h2 tabular-nums">{data?.users ?? '-'}</span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help">Total Projects</span>
          <span className="st-h2 tabular-nums">{data?.projects ?? '-'}</span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help">Live Chains</span>
          <span className="st-h2 tabular-nums" style={{ color: '#5EE139' }}>{data?.liveChains ?? '-'}</span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help">Deployments</span>
          <span className="st-h2 tabular-nums">{data?.deployments ?? '-'}</span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help">Requests (24h)</span>
          <span className="st-h2 tabular-nums">{data?.requests24h ?? '-'}</span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help">Open Tickets</span>
          <span className="st-h2 tabular-nums">{data?.openTickets ?? '-'}</span>
        </div>
      </section>

      {loading ? (
        <LoadingState />
      ) : (
        <section className="st-card" style={{ gap: 10 }}>
          <h2 className="st-title-lg">Platform Health & Live Alerts</h2>
          {!data?.alerts?.length ? (
            <p className="cs-help">No active platform alerts reported.</p>
          ) : (
            data.alerts.map((a) => (
              <div key={a.id} className="st-card-inner" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 13 }}>{a.message}</span>
                <StatusBadge label={a.severity || '-'} tone={statusTone(a.severity)} />
              </div>
            ))
          )}
        </section>
      )}
    </div>
  );
}
