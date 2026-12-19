'use client';

import React from 'react';
import { tDashboard } from '../../lib/i18n';
import { DataTableFrame, EmptyState, SectionCard, StatCard, StatusBadge } from './SharedStates';
import { displayValue, type DashboardScreenProps } from './types';

function formatStorage(kbRaw: unknown, bytesRaw: unknown): string {
  if (kbRaw !== undefined && kbRaw !== null && kbRaw !== '') return `${String(kbRaw)} KB`;
  if (bytesRaw !== undefined && bytesRaw !== null && bytesRaw !== '') {
    const bytes = Number(bytesRaw);
    if (Number.isFinite(bytes)) return `${(bytes / 1024).toFixed(bytes < 1024 ? 2 : 0)} KB`;
  }
  return '-';
}

export default function DataScreen({ data }: DashboardScreenProps) {
  const collections = (data.collections ?? []) as Array<Record<string, unknown>>;
  const hasCounts = collections.some((c) => c.count !== undefined && c.count !== null);
  const totalRecords =
    data.totalRecords !== undefined
      ? String(data.totalRecords)
      : hasCounts
        ? String(collections.reduce((acc, c) => acc + Number(c.count ?? 0), 0))
        : '-';
  const growth = data.growth24h !== undefined ? String(data.growth24h) : '-';
  const totalStorage = formatStorage(data.storageKb, data.storageBytes);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="dsh-stats-grid">
        <StatCard label={tDashboard('dashboard.data.collections')} value={String(collections.length)} hint="Indexed namespaces" icon="database" tone="primary" />
        <StatCard label={tDashboard('dashboard.data.records')} value={totalRecords} hint="Committed rows" icon="table_rows" tone="primary" />
        <StatCard label={tDashboard('dashboard.data.growth')} value={growth} hint="Reported 24h delta" icon="trending_up" tone="success" />
        <StatCard label={tDashboard('dashboard.data.storage')} value={totalStorage} hint="Reported storage use" icon="hard_drive" tone="warning" />
      </div>

      <SectionCard title="State collections" subtitle="Collections, privacy classes, record counts, and storage use.">
        {collections.length === 0 ? (
          <EmptyState />
        ) : (
          <DataTableFrame>
            <table className="dsh-table">
              <thead>
                <tr>
                  <th>Collection</th>
                  <th>Privacy class</th>
                  <th>{tDashboard('dashboard.data.records')}</th>
                  <th>{tDashboard('dashboard.data.storage')}</th>
                </tr>
              </thead>
              <tbody>
                {collections.map((c) => (
                  <tr key={String(c.name)}>
                    <td><code className="dsh-code-inline">{displayValue(c.name)}</code></td>
                    <td>{c.privacyClass ? <StatusBadge status={c.privacyClass} /> : '-'}</td>
                    <td className="tabular-nums">{displayValue(c.count)}</td>
                    <td className="tabular-nums">{formatStorage(c.storageKb, c.storageBytes)}</td>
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
