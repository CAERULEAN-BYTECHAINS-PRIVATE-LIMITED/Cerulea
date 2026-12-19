'use client';

import React, { useState } from 'react';
import { tDashboard } from '../../lib/i18n';
import { getApisBaseUrl, requestDashboard } from '../../lib/panels';
import { ActionNotice, DataTableFrame, EmptyState, SectionCard, StatCard, StatusBadge } from './SharedStates';
import { displayValue, type DashboardScreenProps } from './types';

export default function BillingScreen({ data, token, workspaceId, onRefresh }: DashboardScreenProps) {
  const sub = (data.subscription ?? {}) as Record<string, unknown>;
  const invoices = (data.invoices ?? []) as Array<Record<string, unknown>>;
  const usage = (data.usage ?? {}) as Record<string, unknown>;
  const quotas = (data.quotas ?? {}) as Record<string, unknown>;
  const catalogue = (data.catalogue ?? {}) as { tiers?: Array<{ id: string; name: string; division: string }> };
  const tiers = catalogue.tiers ?? [];

  const [targetTier, setTargetTier] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  const changeTier = async () => {
    if (!workspaceId || !targetTier) return;
    setBusy(true);
    setActionMsg(null);
    try {
      const res = await requestDashboard('/api/billing/change-tier', {
        method: 'POST',
        accessToken: token,
        body: { workspaceId, newTierId: targetTier },
      });
      setActionMsg(
        res.ok
          ? { text: `Tier changed to ${targetTier}.` }
          : { text: res.error?.message ?? 'Tier change failed.', isError: true },
      );
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const rawPeriodEnd = sub.currentPeriodEnd ? String(sub.currentPeriodEnd) : '';
  const periodEndLabel = rawPeriodEnd
    ? Number.isFinite(Date.parse(rawPeriodEnd))
      ? new Date(rawPeriodEnd).toISOString().slice(0, 10)
      : rawPeriodEnd
    : '-';
  const activeTierId = sub.tierId ? String(sub.tierId) : '';
  const isPlanActive = String(sub.status ?? '').toLowerCase() === 'active';
  const eligibleTiers = sub.division
    ? tiers.filter((t) => t.division === String(sub.division))
    : tiers;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="dsh-stats-grid">
        <StatCard label={tDashboard('dashboard.billing.activeTier')} value={displayValue(sub.tierId)} hint="Current plan" icon="workspace_premium" tone="primary" />
        <StatCard label={tDashboard('dashboard.billing.subStatus')} value={displayValue(sub.status)} hint="Subscription state" icon="payments" tone={sub.status === 'active' ? 'success' : 'warning'} />
        <StatCard label="Plan validity" value={periodEndLabel} hint="Current period ends" icon="event" tone={isPlanActive ? 'success' : 'primary'} />
        <StatCard label={tDashboard('dashboard.billing.division')} value={displayValue(sub.division)} hint="Billing division" icon="category" tone="primary" />
        <StatCard
          label={tDashboard('dashboard.billing.quotaUsage')}
          value={
            usage.transactions !== undefined || quotas.transactionsPerMonth !== undefined
              ? `${displayValue(usage.transactions)} / ${displayValue(quotas.transactionsPerMonth)} tx`
              : '-'
          }
          hint="Current cycle"
          icon="data_usage"
          tone="primary"
        />
      </div>

      {workspaceId && eligibleTiers.length > 0 && (
        <SectionCard title={tDashboard('dashboard.billing.changeTier')} subtitle="Switch workspace subscription tier from the live billing catalogue.">
          <div className="dsh-form-row">
            <select className="dsh-select" style={{ maxWidth: 340 }} value={targetTier} onChange={(e) => setTargetTier(e.target.value)}>
              <option value="">Select tier...</option>
              {eligibleTiers.map((t) => {
                const isCurrent = isPlanActive && t.id === activeTierId;
                return (
                  <option key={t.id} value={t.id} disabled={isCurrent}>
                    {t.name} ({t.division}){isCurrent ? ' (Current plan)' : ''}
                  </option>
                );
              })}
            </select>
            <button type="button" className="dsh-btn dsh-btn-primary" disabled={busy || !targetTier || (isPlanActive && targetTier === activeTierId)} onClick={() => { void changeTier(); }}>
              {tDashboard('dashboard.billing.changeTier')}
            </button>
          </div>
        </SectionCard>
      )}

      {actionMsg && <ActionNotice message={actionMsg.text} isError={actionMsg.isError} />}

      <SectionCard title={tDashboard('dashboard.billing.invoices')} subtitle="Generated invoices and downloadable documents.">
        {invoices.length === 0 ? (
          <EmptyState />
        ) : (
          <DataTableFrame>
            <table className="dsh-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Tier</th>
                  <th>Total (USD)</th>
                  <th>{tDashboard('dashboard.col.status')}</th>
                  <th>{tDashboard('dashboard.col.created')}</th>
                  <th>{tDashboard('dashboard.col.action')}</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => {
                  const invId = String(inv.id);
                  return (
                    <tr key={invId}>
                      <td><code className="dsh-code-inline">{invId}</code></td>
                      <td>{displayValue(inv.tierId)}</td>
                      <td className="tabular-nums">{inv.totalUsd !== undefined ? `$${String(inv.totalUsd)}` : '-'}</td>
                      <td><StatusBadge status={inv.status} /></td>
                      <td className="font-mono" style={{ fontSize: 12 }}>{displayValue(inv.createdAt)}</td>
                      <td>
                        <a
                          href={`${getApisBaseUrl()}/api/billing/invoices/${encodeURIComponent(invId)}/document`}
                          target="_blank"
                          rel="noreferrer"
                          className="dsh-btn"
                        >
                          {tDashboard('dashboard.billing.viewInvoice')} / {tDashboard('dashboard.billing.downloadInvoice')}
                        </a>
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
