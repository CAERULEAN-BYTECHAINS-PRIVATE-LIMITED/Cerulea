'use client';

import React from 'react';
import { tDashboard } from '../../lib/i18n';
import { DataTableFrame, EmptyState, SectionCard, StatCard, StatusBadge } from './SharedStates';
import { displayValue, type DashboardScreenProps } from './types';

function formatUptime(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '-';
  const num = Number(raw);
  if (!Number.isFinite(num)) return String(raw);
  const pct = num > 100 ? num / 100 : num;
  return `${pct.toFixed(pct % 1 === 0 ? 0 : 2)}%`;
}

export default function ValidatorsScreen({ data }: DashboardScreenProps) {
  const items = (data.items ?? data.validators ?? []) as Array<Record<string, unknown>>;
  const hasEligibility = items.some((v) => v.eligible !== undefined || v.active !== undefined);
  const eligibleCount = hasEligibility
    ? items.filter((v) => (v.eligible !== undefined ? v.eligible === true : v.active === true)).length
    : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="dsh-stats-grid">
        <StatCard label="Total validators" value={String(items.length)} hint="Active committee registry" icon="verified_user" tone="primary" />
        <StatCard label="Eligible" value={eligibleCount !== null ? String(eligibleCount) : '-'} hint="Reported eligibility" icon="check_circle" tone="success" />
        <StatCard
          label="Demoted / Inactive"
          value={eligibleCount !== null ? String(Math.max(0, items.length - eligibleCount)) : '-'}
          hint="Needs standing recovery"
          icon="warning"
          tone="warning"
        />
      </div>

      <SectionCard title="Validator set" subtitle="Set membership, standing, challenge history, and eligibility.">
        {items.length === 0 ? (
          <EmptyState />
        ) : (
          <DataTableFrame>
            <table className="dsh-table">
              <thead>
                <tr>
                  <th>{tDashboard('dashboard.validators.identity')}</th>
                  <th>{tDashboard('dashboard.validators.trustScore')}</th>
                  <th>{tDashboard('dashboard.validators.uptime')}</th>
                  <th>{tDashboard('dashboard.validators.authoredMissed')}</th>
                  <th>{tDashboard('dashboard.validators.custody')}</th>
                  <th>{tDashboard('dashboard.validators.eligibility')}</th>
                  <th>{tDashboard('dashboard.validators.penalties')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((v, i) => {
                  const cust = (v.custodyChallenges ?? {}) as Record<string, unknown>;
                  const eligibleFlag =
                    v.eligible !== undefined
                      ? Boolean(v.eligible)
                      : v.active !== undefined
                        ? Boolean(v.active)
                        : null;
                  return (
                    <tr key={String(v.id ?? v.identity ?? i)}>
                      <td><code className="dsh-code-inline">{displayValue(v.identity ?? v.pubKey)}</code></td>
                      <td className="tabular-nums">{displayValue(v.standing)}</td>
                      <td className="tabular-nums">{formatUptime(v.uptimePct)}</td>
                      <td className="tabular-nums">
                        {displayValue(v.authoredBlocks)} / {displayValue(v.missedSlots)}
                      </td>
                      <td className="tabular-nums">
                        {displayValue(cust.answered)} / {displayValue(cust.missed)}
                      </td>
                      <td>
                        {eligibleFlag === null ? (
                          '-'
                        ) : (
                          <StatusBadge status={eligibleFlag ? 'eligible' : 'demoted'} label={eligibleFlag ? 'Eligible' : 'Demoted'} />
                        )}
                      </td>
                      <td className="tabular-nums">{displayValue(v.penalties)}</td>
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
