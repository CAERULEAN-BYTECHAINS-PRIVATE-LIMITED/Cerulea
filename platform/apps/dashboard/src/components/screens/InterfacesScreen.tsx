'use client';

import React from 'react';
import { tDashboard } from '../../lib/i18n';
import { DataTableFrame, EmptyState, SectionCard, StatCard, StatusBadge } from './SharedStates';
import { displayValue, type DashboardScreenProps } from './types';

export default function InterfacesScreen({ data }: DashboardScreenProps) {
  const metrics = (data.metrics ?? {}) as Record<string, unknown>;
  const bridges = (data.bridgeMessages ?? []) as Array<Record<string, unknown>>;
  const desc = (data.description ?? {}) as Record<string, unknown>;
  const endpoints = Array.isArray(desc.endpoints) ? (desc.endpoints as Array<Record<string, unknown>>) : [];

  const hasPercentiles =
    metrics.p50Ms !== undefined || metrics.p95Ms !== undefined || metrics.p99Ms !== undefined;
  const percentileLabel = hasPercentiles
    ? `${displayValue(metrics.p50Ms)} / ${displayValue(metrics.p95Ms)} / ${displayValue(metrics.p99Ms)} ms`
    : '-';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="dsh-stats-grid">
        <StatCard
          label={tDashboard('dashboard.interfaces.requests')}
          value={displayValue(metrics.totalRequests)}
          hint="Reported endpoint traffic"
          icon="api"
          tone="primary"
        />
        <StatCard
          label={tDashboard('dashboard.interfaces.errorRate')}
          value={metrics.errorRatePct !== undefined ? `${String(metrics.errorRatePct)}%` : '-'}
          hint="Reported error rate"
          icon="error_outline"
          tone="warning"
        />
        <StatCard
          label={tDashboard('dashboard.interfaces.percentiles')}
          value={percentileLabel}
          hint="Reported p50 / p95 / p99"
          icon="speed"
          tone="primary"
        />
      </div>

      <div className="dsh-grid-2">
        <SectionCard title={tDashboard('dashboard.interfaces.endpoints')} subtitle="Generated surface endpoints from deployment description.">
          {endpoints.length === 0 ? (
            <EmptyState message="No generated endpoints reported for the active deployment yet." />
          ) : (
            <DataTableFrame>
              <table className="dsh-table">
                <thead>
                  <tr>
                    <th>Method</th>
                    <th>Path</th>
                    <th>Traffic</th>
                    <th>{tDashboard('dashboard.interfaces.errorRate')}</th>
                  </tr>
                </thead>
                <tbody>
                  {endpoints.map((ep, i) => (
                    <tr key={`${String(ep.path)}-${i}`}>
                      <td>{ep.method ? <span className="dsh-badge dsh-badge-primary font-mono">{String(ep.method)}</span> : '-'}</td>
                      <td><code className="dsh-code-inline">{displayValue(ep.path)}</code></td>
                      <td className="tabular-nums">{displayValue(ep.traffic)}</td>
                      <td className="tabular-nums">{displayValue(ep.errorRate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTableFrame>
          )}
        </SectionCard>

        <SectionCard title={tDashboard('dashboard.interfaces.bridges')} subtitle="Cross-chain or bridge messages indexed from Explorer.">
          {bridges.length === 0 ? (
            <EmptyState />
          ) : (
            <DataTableFrame>
              <table className="dsh-table">
                <thead>
                  <tr>
                    <th>Endpoints</th>
                    <th>Commitment</th>
                    <th>Published</th>
                  </tr>
                </thead>
                <tbody>
                  {bridges.map((b) => (
                    <tr key={String(b.id)}>
                      <td>{displayValue(b.sourceEndpoint)} to {displayValue(b.targetEndpoint)}</td>
                      <td><code className="dsh-code-inline">{displayValue(b.commitment)}</code></td>
                      <td>
                        {b.published === undefined ? '-' : <StatusBadge status={b.published ? 'active' : 'private'} label={b.published ? 'Yes' : 'Private'} />}
                      </td>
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
