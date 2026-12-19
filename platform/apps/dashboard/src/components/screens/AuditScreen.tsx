'use client';

import React, { useMemo, useState } from 'react';
import { tDashboard } from '../../lib/i18n';
import { formatAuditCsv } from '../../lib/panels';
import { DataTableFrame, EmptyState, SectionCard, StatCard, StatusBadge } from './SharedStates';
import { displayValue, type DashboardScreenProps } from './types';

export default function AuditScreen({ data }: DashboardScreenProps) {
  const [auditSearch, setAuditSearch] = useState('');
  const allEvents = (data.events ?? []) as Array<Record<string, unknown>>;

  const events = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return allEvents;
    return allEvents.filter(
      (ev) =>
        String(ev.action ?? '').toLowerCase().includes(q) ||
        String(ev.actorId ?? '').toLowerCase().includes(q),
    );
  }, [allEvents, auditSearch]);

  const exportCsv = () => {
    const csv = formatAuditCsv(events);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cerulea-audit.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="dsh-stats-grid">
        <StatCard label="Total events" value={String(allEvents.length)} hint="Fetched audit log" icon="history" tone="primary" />
        <StatCard label="Matching filter" value={String(events.length)} hint={auditSearch.trim() ? 'Filtered results' : 'All records'} icon="filter_list" tone="primary" />
      </div>

      <SectionCard
        title="Audit log"
        subtitle="Filter by actor or action and export the current view to CSV."
        action={
          <button type="button" className="dsh-btn dsh-btn-primary" onClick={exportCsv}>
            <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">download</span>
            <span>{tDashboard('dashboard.audit.exportCsv')}</span>
          </button>
        }
      >
        <div className="dsh-toolbar">
          <input
            className="dsh-input"
            style={{ maxWidth: 380 }}
            value={auditSearch}
            onChange={(e) => setAuditSearch(e.target.value)}
            placeholder={tDashboard('dashboard.audit.filterPlaceholder')}
          />
        </div>

        {events.length === 0 ? (
          <EmptyState />
        ) : (
          <DataTableFrame>
            <table className="dsh-table">
              <thead>
                <tr>
                  <th>Actor</th>
                  <th>{tDashboard('dashboard.col.action')}</th>
                  <th>Outcome</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {events.map((ev) => (
                  <tr key={String(ev.id)}>
                    <td><code className="dsh-code-inline">{displayValue(ev.actorId)}</code></td>
                    <td style={{ fontWeight: 500 }}>{displayValue(ev.action)}</td>
                    <td><StatusBadge status={ev.outcome} /></td>
                    <td className="font-mono" style={{ fontSize: 12 }}>{displayValue(ev.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableFrame>
        )}
      </SectionCard>
    </div>
  );
}
