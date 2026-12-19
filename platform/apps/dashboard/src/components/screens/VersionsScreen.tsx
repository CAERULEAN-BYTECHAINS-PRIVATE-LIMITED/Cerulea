'use client';

import React, { useState } from 'react';
import { tDashboard } from '../../lib/i18n';
import { requestDashboard } from '../../lib/panels';
import { ActionNotice, DataTableFrame, EmptyState, SectionCard, StatusBadge } from './SharedStates';
import { displayValue, type DashboardScreenProps } from './types';

function formatRollbackWindow(item: Record<string, unknown>): string {
  if (typeof item.rollbackWindow === 'string' && item.rollbackWindow.trim()) {
    return item.rollbackWindow;
  }
  const deadlineRaw = typeof item.rollbackDeadline === 'string' ? item.rollbackDeadline : '';
  if (!deadlineRaw) return '-';
  const deadlineMs = Date.parse(deadlineRaw);
  if (!Number.isFinite(deadlineMs)) return deadlineRaw;
  const formatted = new Date(deadlineMs).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  const isOpen =
    item.rollbackWindowState === 'open' ||
    (item.rollbackWindowState === undefined && Date.now() <= deadlineMs);
  return isOpen ? `Open until ${formatted}` : `Closed (${formatted})`;
}

export default function VersionsScreen({ data, token, deploymentId, onRefresh }: DashboardScreenProps) {
  const migrations = (data.migrations ?? []) as Array<Record<string, unknown>>;
  const projects = (data.projects ?? []) as Array<Record<string, unknown>>;
  const snapshots = (data.snapshots ?? []) as Array<Record<string, unknown>>;
  const contracts = (data.contracts ?? []) as Array<Record<string, unknown>>;
  const rows =
    migrations.length > 0
      ? migrations
      : snapshots.length > 0
        ? snapshots
        : projects.length > 0
          ? projects
          : contracts;

  const [busy, setBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  const createSnapshot = async () => {
    if (!deploymentId) return;
    setBusy(true);
    setActionMsg(null);
    try {
      const res = await requestDashboard(`/api/deployments/${encodeURIComponent(deploymentId)}/snapshots`, {
        method: 'POST',
        accessToken: token,
        body: { label: `snapshot-${Date.now()}` },
      });
      setActionMsg(
        res.ok
          ? { text: 'Snapshot created.' }
          : { text: res.error?.message ?? 'Snapshot failed.', isError: true },
      );
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const rollbackDeployment = async () => {
    if (!deploymentId) return;
    setBusy(true);
    setActionMsg(null);
    try {
      const res = await requestDashboard(`/api/deployments/${encodeURIComponent(deploymentId)}/rollback`, {
        method: 'POST',
        accessToken: token,
        body: {},
      });
      setActionMsg(
        res.ok
          ? { text: 'Rollback executed.' }
          : { text: res.error?.message ?? 'Rollback failed.', isError: true },
      );
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {actionMsg && <ActionNotice message={actionMsg.text} isError={actionMsg.isError} />}

      <SectionCard
        title="Versions & rollback windows"
        subtitle={deploymentId ? `${tDashboard('dashboard.deployment.label')}: ${deploymentId}` : tDashboard('dashboard.versions.migrations')}
        action={
          deploymentId ? (
            <div className="dsh-form-row" style={{ gap: 8 }}>
              <button type="button" className="dsh-btn dsh-btn-primary" disabled={busy} onClick={() => { void createSnapshot(); }}>
                {tDashboard('dashboard.versions.createSnapshot')}
              </button>
              <button type="button" className="dsh-btn dsh-btn-danger" disabled={busy} onClick={() => { void rollbackDeployment(); }}>
                {tDashboard('dashboard.versions.rollback')}
              </button>
            </div>
          ) : undefined
        }
      >
        {rows.length === 0 ? (
          <EmptyState />
        ) : (
          <DataTableFrame>
            <table className="dsh-table">
              <thead>
                <tr>
                  <th>Project / Snapshot / Blueprint</th>
                  <th>Version / Hash</th>
                  <th>{tDashboard('dashboard.versions.rollbackWindow')}</th>
                  <th>{tDashboard('dashboard.col.status')}</th>
                  <th>{tDashboard('dashboard.col.updated')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((item, idx) => (
                  <tr key={String(item.id ?? idx)}>
                    <td style={{ fontWeight: 500 }}>
                      {displayValue(
                        item.label ??
                          item.name ??
                          (item.fromVersion && item.toVersion ? `${String(item.fromVersion)} -> ${String(item.toVersion)}` : item.id),
                      )}
                    </td>
                    <td>
                      <code className="dsh-code-inline">
                        {item.blueprintHash ?? item.digest ?? item.toVersion ?? item.version
                          ? String(item.blueprintHash ?? item.digest ?? item.toVersion ?? item.version).slice(0, 18)
                          : '-'}
                      </code>
                    </td>
                    <td className="tabular-nums">{formatRollbackWindow(item)}</td>
                    <td>{item.status ? <StatusBadge status={item.status} /> : item.direction ? <StatusBadge status="active" label={String(item.direction)} /> : '-'}</td>
                    <td className="font-mono" style={{ fontSize: 12 }}>{displayValue(item.executedAt ?? item.createdAt ?? item.updatedAt)}</td>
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
