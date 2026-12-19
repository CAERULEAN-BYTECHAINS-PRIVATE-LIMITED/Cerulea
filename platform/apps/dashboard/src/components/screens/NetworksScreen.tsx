'use client';

import React, { useState } from 'react';
import { tDashboard } from '../../lib/i18n';
import { requestDashboard } from '../../lib/panels';
import { ActionNotice, DataTableFrame, EmptyState, SectionCard, StatCard, StatusBadge } from './SharedStates';
import { displayValue, type DashboardScreenProps } from './types';

export default function NetworksScreen({ data, token, onRefresh }: DashboardScreenProps) {
  const rows = (data.deployments ?? []) as Array<Record<string, unknown>>;
  const stats = (data.stats ?? {}) as Record<string, unknown>;
  const [busy, setBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  const runningCount = rows.filter((r) => ['running', 'active', 'deployed'].includes(String(r.status ?? '').toLowerCase())).length;
  const pausedCount = rows.filter((r) => String(r.status ?? '').toLowerCase() === 'paused').length;

  const togglePause = async (id: string, isPaused: boolean) => {
    setBusy(true);
    setActionMsg(null);
    try {
      const res = await requestDashboard(`/api/deployments/${encodeURIComponent(id)}/${isPaused ? 'resume' : 'pause'}`, {
        method: 'POST',
        accessToken: token,
        body: {},
      });
      setActionMsg(
        res.ok
          ? { text: `Deployment ${id} updated.` }
          : { text: res.error?.message ?? 'Action failed.', isError: true },
      );
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="dsh-stats-grid">
        <StatCard label="Total deployments" value={String(rows.length)} hint="Workspace registry" icon="lan" tone="primary" />
        <StatCard label="Running" value={String(runningCount)} hint="Live networks" icon="check_circle" tone="success" />
        <StatCard label="Paused" value={String(pausedCount)} hint="Halted networks" icon="pause_circle" tone="warning" />
        <StatCard label="Chain height" value={stats.blockHeight !== undefined ? `#${String(stats.blockHeight)}` : '-'} hint="From Explorer stats" icon="deployed_code" tone="primary" />
      </div>

      {actionMsg && <ActionNotice message={actionMsg.text} isError={actionMsg.isError} />}

      <SectionCard title="Networks & deployments" subtitle="Status, height, peers, target, and live address.">
        {rows.length === 0 ? (
          <EmptyState />
        ) : (
          <DataTableFrame>
            <table className="dsh-table">
              <thead>
                <tr>
                  <th>Network / Deployment</th>
                  <th>{tDashboard('dashboard.col.status')}</th>
                  <th>Target</th>
                  <th>Height</th>
                  <th>Live address</th>
                  <th>{tDashboard('dashboard.col.action')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => {
                  const id = String(d.id);
                  const isPaused = String(d.status ?? '').toLowerCase() === 'paused';
                  const height = d.height ?? stats.blockHeight;
                  return (
                    <tr key={id}>
                      <td><code className="dsh-code-inline">{id}</code></td>
                      <td><StatusBadge status={d.status} /></td>
                      <td>{displayValue(d.target)}</td>
                      <td className="tabular-nums">{displayValue(height)}</td>
                      <td className="font-mono">{displayValue(d.liveAddress)}</td>
                      <td>
                        {!d.isNodeOnly && (
                          <button
                            type="button"
                            className="dsh-btn"
                            disabled={busy}
                            onClick={() => { void togglePause(id, isPaused); }}
                          >
                            {isPaused ? tDashboard('dashboard.networks.resume') : tDashboard('dashboard.networks.pause')}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </DataTableFrame>
        )}
      </SectionCard>
    </div>
  );
}
