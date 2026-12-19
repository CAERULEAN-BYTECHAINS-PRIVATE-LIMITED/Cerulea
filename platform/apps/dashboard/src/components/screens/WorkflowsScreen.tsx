'use client';

import React from 'react';
import { tDashboard } from '../../lib/i18n';
import { DataTableFrame, EmptyState, SectionCard, StatCard, StatusBadge } from './SharedStates';
import { displayValue, type DashboardScreenProps } from './types';

export default function WorkflowsScreen({ data }: DashboardScreenProps) {
  const events = (data.events ?? []) as Array<Record<string, unknown>>;
  const projects = (data.projects ?? []) as Array<Record<string, unknown>>;
  const txs = (data.transactions ?? []) as Array<Record<string, unknown>>;
  const rows = events.length > 0 ? events : projects.length > 0 ? projects : txs;

  const settled = rows.filter((r) => ['finalized', 'settled', 'deployed'].includes(String(r.status ?? '').toLowerCase())).length;
  const waiting = rows.filter((r) => ['pending', 'waiting', 'draft', 'building'].includes(String(r.status ?? '').toLowerCase())).length;
  const stalled = rows.filter((r) => String(r.status ?? '').toLowerCase() === 'stalled').length;
  const breached = rows.filter((r) => ['failed', 'breached'].includes(String(r.status ?? '').toLowerCase())).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="dsh-stats-grid">
        <StatCard label={tDashboard('dashboard.workflows.settled')} value={String(settled)} hint="Completed instances" icon="check_circle" tone="success" />
        <StatCard label={tDashboard('dashboard.workflows.waiting')} value={String(waiting)} hint="In progress" icon="schedule" tone="warning" />
        <StatCard label={tDashboard('dashboard.workflows.stalled')} value={String(stalled)} hint="Needs attention" icon="pause_circle" tone="warning" />
        <StatCard label={tDashboard('dashboard.workflows.breached')} value={String(breached)} hint="Failed or overdue" icon="error" tone="error" />
      </div>

      <SectionCard title="Workflow instances & events" subtitle="Active, stalled, and completed deployment or chain activity.">
        {rows.length === 0 ? (
          <EmptyState />
        ) : (
          <DataTableFrame>
            <table className="dsh-table">
              <thead>
                <tr>
                  <th>Event / Project / Action</th>
                  <th>{tDashboard('dashboard.col.status')}</th>
                  <th>{tDashboard('dashboard.col.updated')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr key={String(row.id ?? row.hash ?? idx)}>
                    <td>{displayValue(row.event ?? row.action ?? row.name ?? row.id)}</td>
                    <td>{row.status ? <StatusBadge status={row.status} /> : '-'}</td>
                    <td className="font-mono" style={{ fontSize: 12 }}>
                      {displayValue(row.createdAt ?? row.updatedAt ?? (row.block ? `#${String(row.block)}` : undefined))}
                    </td>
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
