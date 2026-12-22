'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { EmptyState, ErrorBanner, LoadingState, StatusBadge, statusTone } from './SharedStates';
import { extractArray, fetchJson, formatDate } from './api';
import type { AuditLogEntry } from './types';

export function DashboardAuditLogsScreen({ title = 'Audit Logs', endpoint = '/api/dashboard/audit-logs' }: { title?: string; endpoint?: string }) {
  const [rows, setRows] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchJson<unknown>(endpoint);
    if (!res.ok) {
      setError(res.error || 'Could not load audit logs.');
      setRows([]);
    } else {
      setRows(extractArray<AuditLogEntry>(res.data, ['logs', 'entries', 'items', 'data']));
    }
    setLoading(false);
  }, [endpoint]);

  useEffect(() => {
    void load();
  }, [load]);

  const failures = rows.filter((e) => ['failed', 'error'].includes((e.status || e.severity || '').toLowerCase())).length;
  const warnings = rows.filter((e) => ['warning', 'warn'].includes((e.status || e.severity || '').toLowerCase())).length;
  const today = new Date().toISOString().slice(0, 10);
  const todayCount = rows.filter((e) => (e.timestamp || e.createdAt || '').startsWith(today)).length;

  const exportCsv = () => {
    const header = 'time,actor,action,resource,status';
    const body = rows.map((e) => [
      e.timestamp || e.createdAt || '',
      e.actorEmail || e.actor || '',
      e.action,
      e.resource || e.target || '',
      e.status || e.severity || '',
    ].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
    const blob = new Blob([[header, ...body].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'audit-logs.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="cs-between">
        <h1 className="st-h1">{title}</h1>
        <div className="cs-row">
          <button type="button" className="st-btn-outline" onClick={load}>Refresh</button>
          <button type="button" className="st-btn-primary" onClick={exportCsv} disabled={rows.length === 0}>Export CSV</button>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <section className="st-grid-4">
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Total Events</span>
          <span className="st-h2 tabular-nums">{rows.length}</span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Today</span>
          <span className="st-h2 tabular-nums">{todayCount}</span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Failures</span>
          <span className="st-h2 tabular-nums" style={{ color: failures > 0 ? 'var(--error)' : 'var(--on-surface)' }}>{failures}</span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Warnings</span>
          <span className="st-h2 tabular-nums" style={{ color: warnings > 0 ? 'var(--secondary-dark)' : 'var(--on-surface)' }}>{warnings}</span>
        </div>
      </section>

      {loading ? (
        <LoadingState />
      ) : rows.length === 0 ? (
        <EmptyState icon="receipt_long" title="No audit events recorded" description="Events appear automatically as actions run against Cerulea APIs." />
      ) : (
        <section className="cs-table-wrap">
          <table className="cs-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Actor</th>
                <th>Plain-Language Event</th>
                <th>Resource</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id}>
                  <td style={{ whiteSpace: 'nowrap' }} className="tabular-nums">{formatDate(e.timestamp || e.createdAt)}</td>
                  <td>{e.actorEmail || e.actor || '-'}</td>
                  <td className="font-mono">{e.action}</td>
                  <td>{e.resource || e.target || '-'}</td>
                  <td><StatusBadge label={e.status || e.severity || '-'} tone={statusTone(e.status || e.severity)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
