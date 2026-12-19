'use client';

import React from 'react';
import { tDashboard } from '../../lib/i18n';
import { DataTableFrame, EmptyState, SectionCard, StatCard, StatusBadge } from './SharedStates';
import { displayValue, type DashboardScreenProps } from './types';

export default function ConsensusScreen({ data }: DashboardScreenProps) {
  const stats = (data.stats ?? data) as Record<string, unknown>;
  const blocks = (data.blocks ?? []) as Array<Record<string, unknown>>;
  const rawClasses = data.classes ?? stats.assuranceClasses ?? stats.thresholds;
  const classes = Array.isArray(rawClasses) ? (rawClasses as Array<Record<string, unknown>>) : [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="dsh-stats-grid">
        <StatCard
          label={tDashboard('dashboard.overview.blockHeight')}
          value={stats.blockHeight !== undefined ? `#${String(stats.blockHeight)}` : '-'}
          hint="Current finalized head"
          icon="deployed_code"
          tone="primary"
        />
        <StatCard
          label="Validators"
          value={displayValue(stats.validators)}
          hint="Active voting set"
          icon="verified_user"
          tone="success"
        />
        <StatCard
          label={tDashboard('dashboard.overview.latency')}
          value={stats.finalityMs !== undefined ? `${String(stats.finalityMs)} ms` : '-'}
          hint="Measured commit window"
          icon="timer"
          tone="warning"
        />
      </div>

      <div className="dsh-grid-2">
        <SectionCard title={tDashboard('dashboard.consensus.thresholds')} subtitle="Live assurance class weights returned by Cerulea APIs.">
          {classes.length === 0 ? (
            <EmptyState message="No assurance class thresholds returned by Cerulea APIs yet." />
          ) : (
            <DataTableFrame>
              <table className="dsh-table">
                <thead>
                  <tr>
                    <th>Class</th>
                    <th>Required weight</th>
                    <th>Window delay</th>
                    <th>{tDashboard('dashboard.col.status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {classes.map((c, i) => (
                    <tr key={String(c.name ?? i)}>
                      <td style={{ fontWeight: 600 }}>{displayValue(c.name)}</td>
                      <td className="tabular-nums font-mono">{displayValue(c.threshold)}</td>
                      <td>{displayValue(c.delay)}</td>
                      <td>{c.status ? <StatusBadge status={c.status} /> : '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTableFrame>
          )}
        </SectionCard>

        <SectionCard title={tDashboard('dashboard.consensus.recentWeights')} subtitle="Latest blocks returned from Explorer API.">
          {blocks.length === 0 ? (
            <EmptyState />
          ) : (
            <DataTableFrame>
              <table className="dsh-table">
                <thead>
                  <tr>
                    <th>Height</th>
                    <th>Author</th>
                    <th>Commit weight</th>
                    <th>Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {blocks.slice(0, 12).map((b) => (
                    <tr key={String(b.height)}>
                      <td className="tabular-nums font-mono">#{String(b.height)}</td>
                      <td><code className="dsh-code-inline">{displayValue(b.author)}</code></td>
                      <td className="tabular-nums">{b.commitWeight !== undefined ? `${String(b.commitWeight)}%` : '-'}</td>
                      <td className="font-mono" style={{ fontSize: 12 }}>{displayValue(b.timestamp)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTableFrame>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
