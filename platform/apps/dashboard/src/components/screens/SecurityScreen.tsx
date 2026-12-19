'use client';

import React from 'react';
import { tDashboard } from '../../lib/i18n';
import { DataTableFrame, EmptyState, SectionCard, StatCard, StatusBadge } from './SharedStates';
import { displayValue, type DashboardScreenProps } from './types';

export default function SecurityScreen({ data }: DashboardScreenProps) {
  const user = (data.user ?? {}) as Record<string, unknown>;
  const alerts = (data.alerts ?? []) as Array<Record<string, unknown>>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="dsh-stats-grid">
        <StatCard
          label={tDashboard('dashboard.security.account')}
          value={displayValue(user.email)}
          hint="Current operator session"
          icon="account_circle"
          tone="primary"
        />
        <StatCard
          label={tDashboard('dashboard.security.secondFactor')}
          value={user.totpEnabled === undefined ? '-' : user.totpEnabled ? 'Active (TOTP)' : 'Pending'}
          hint="Multi-factor verification"
          icon="shield"
          tone={user.totpEnabled === undefined ? 'primary' : user.totpEnabled ? 'success' : 'warning'}
        />
        <StatCard
          label={tDashboard('dashboard.security.alerts')}
          value={String(alerts.length)}
          hint="Active telemetry alerts"
          icon="notifications_active"
          tone={alerts.length > 0 ? 'error' : 'success'}
        />
      </div>

      <SectionCard title="Security & anomaly alerts" subtitle="Authentication events, denied operations, and active rules.">
        {alerts.length === 0 ? (
          <EmptyState message={tDashboard('dashboard.security.noAlerts')} />
        ) : (
          <DataTableFrame>
            <table className="dsh-table">
              <thead>
                <tr>
                  <th>Severity</th>
                  <th>Rule</th>
                  <th>Message</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {alerts.map((a) => (
                  <tr key={String(a.id)}>
                    <td><StatusBadge status={a.severity} /></td>
                    <td><code className="dsh-code-inline">{displayValue(a.rule)}</code></td>
                    <td>{displayValue(a.message)}</td>
                    <td className="font-mono" style={{ fontSize: 12 }}>{displayValue(a.raisedAt)}</td>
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
