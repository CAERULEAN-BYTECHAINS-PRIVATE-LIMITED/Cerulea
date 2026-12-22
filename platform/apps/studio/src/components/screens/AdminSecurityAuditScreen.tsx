'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { EmptyState, ErrorBanner, LoadingState, StatusBadge, statusTone } from './SharedStates';
import { extractArray, fetchJson, formatDate } from './api';
import type { AuditLogEntry } from './types';

export function AdminSecurityAuditScreen({ title = 'Security & Audit' }: { title?: string }) {
  const [rows, setRows] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchJson<unknown>('/api/dashboard/audit-logs');
    if (!res.ok) {
      setError(res.error || 'Could not load security audit stream.');
      setRows([]);
    } else {
      setRows(extractArray<AuditLogEntry>(res.data, ['logs', 'entries', 'items', 'data']));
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
        <EmptyState icon="shield" title="No security events recorded" />
      ) : (
        <div className="cs-table-wrap">
          <table className="cs-table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Actor</th>
                <th>Event</th>
                <th>Resource</th>
                <th>Outcome</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id}>
                  <td style={{ whiteSpace: 'nowrap' }} className="tabular-nums">{formatDate(e.timestamp || e.createdAt)}</td>
                  <td>{e.actorEmail || e.actor || '-'}</td>
                  <td className="font-mono">{e.action}</td>
                  <td>{e.resource || e.target || '-'}</td>
                  <td><StatusBadge label={e.severity || e.status || '-'} tone={statusTone(e.severity || e.status)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
