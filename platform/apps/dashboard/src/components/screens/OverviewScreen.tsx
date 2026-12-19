'use client';

import React from 'react';
import { tDashboard } from '../../lib/i18n';
import { DataTableFrame, EmptyState, SectionCard, StatCard, StatusBadge } from './SharedStates';
import { displayValue, type DashboardScreenProps } from './types';

export default function OverviewScreen({ data }: DashboardScreenProps) {
  const health = (data.health ?? data) as Record<string, unknown>;
  const stats = (data.stats ?? {}) as Record<string, unknown>;
  const deployments = (data.deployments ?? []) as Array<Record<string, unknown>>;
  const failedDeps = deployments.filter((d) => String(d.status ?? '').toLowerCase() === 'failed');

  const isHealthy = health.ok === true;
  const serviceLabel = health.ok === undefined ? '-' : isHealthy ? 'Operational' : 'Degraded';
  const modeHint = health.mode ? `Mode: ${String(health.mode)}` : 'Live health probe';
  const heightVal = stats.blockHeight !== undefined ? `#${String(stats.blockHeight)}` : '-';
  const rateVal = stats.rateTps !== undefined ? `${String(stats.rateTps)} tx/s` : '-';
  const finalityVal = stats.finalityMs !== undefined ? `${String(stats.finalityMs)} ms` : '-';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="dsh-stats-grid">
        <StatCard
          label={tDashboard('dashboard.overview.serviceStatus')}
          value={serviceLabel}
          hint={modeHint}
          icon="health_and_safety"
          tone={health.ok === undefined ? 'primary' : isHealthy ? 'success' : 'warning'}
        />
        <StatCard
          label={tDashboard('dashboard.overview.blockHeight')}
          value={heightVal}
          hint="Current chain head"
          icon="deployed_code"
          tone="primary"
        />
        <StatCard
          label={tDashboard('dashboard.overview.throughput')}
          value={rateVal}
          hint="Measured throughput"
          icon="speed"
          tone="warning"
        />
        <StatCard
          label={tDashboard('dashboard.overview.latency')}
          value={finalityVal}
          hint="Recent commit window"
          icon="timer"
          tone="primary"
        />
        <StatCard
          label={tDashboard('dashboard.overview.deployments')}
          value={String(deployments.length)}
          hint="Active workspace total"
          icon="lan"
          tone="primary"
        />
      </div>

      <SectionCard
        title={tDashboard('dashboard.overview.attentionTitle')}
        subtitle="Deployments reporting a failed state or needing verification."
      >
        {failedDeps.length === 0 ? (
          <EmptyState message={tDashboard('dashboard.overview.allHealthy')} />
        ) : (
          <DataTableFrame>
            <table className="dsh-table">
              <thead>
                <tr>
                  <th>Deployment</th>
                  <th>{tDashboard('dashboard.col.status')}</th>
                  <th>Recommended action</th>
                </tr>
              </thead>
              <tbody>
                {failedDeps.map((d) => (
                  <tr key={String(d.id)}>
                    <td><code className="dsh-code-inline">{String(d.id)}</code></td>
                    <td><StatusBadge status={d.status} /></td>
                    <td>Inspect deployment logs and run verification before redeploying.</td>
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
