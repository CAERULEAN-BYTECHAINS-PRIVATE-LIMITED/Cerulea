'use client';

import React from 'react';
import { tDashboard } from '../../lib/i18n';
import { DataTableFrame, EmptyState, SectionCard, StatCard, StatusBadge } from './SharedStates';
import { displayValue, type DashboardScreenProps } from './types';

export default function GovernanceScreen({ data }: DashboardScreenProps) {
  const items = (data.items ?? []) as Array<Record<string, unknown>>;
  const openCount = items.filter((g) => ['open', 'active', 'voting'].includes(String(g.status ?? '').toLowerCase())).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="dsh-stats-grid">
        <StatCard label="Total proposals" value={String(items.length)} hint="Governance ledger" icon="gavel" tone="primary" />
        <StatCard label="Open / Active" value={String(openCount)} hint="Awaiting quorum" icon="how_to_vote" tone="warning" />
      </div>

      <SectionCard title="Proposals & change history" subtitle="Open proposals, assurance class, quorum, and outcomes.">
        {items.length === 0 ? (
          <EmptyState />
        ) : (
          <DataTableFrame>
            <table className="dsh-table">
              <thead>
                <tr>
                  <th>Proposal</th>
                  <th>Class</th>
                  <th>Quorum</th>
                  <th>Outcome</th>
                  <th>{tDashboard('dashboard.col.status')}</th>
                  <th>{tDashboard('dashboard.col.updated')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((g) => (
                  <tr key={String(g.id)}>
                    <td style={{ fontWeight: 500 }}>{displayValue(g.title)}</td>
                    <td>{displayValue(g.class)}</td>
                    <td className="tabular-nums">{g.quorumPct !== undefined ? `${String(g.quorumPct)}%` : '-'}</td>
                    <td>{displayValue(g.outcome)}</td>
                    <td>{g.status ? <StatusBadge status={g.status} /> : '-'}</td>
                    <td className="font-mono" style={{ fontSize: 12 }}>{displayValue(g.updatedAt)}</td>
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
