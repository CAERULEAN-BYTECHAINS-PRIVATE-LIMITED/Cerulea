'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { BrandMark, EmptyState, ErrorBanner, LoadingState, StatusBadge, ThemeToggle } from './SharedStates';
import { PrimaryTopNav, ProfileMenu } from './StudioAppShell';
import { extractArray, fetchJson } from './api';
import type { PricingAddOn, PricingTier } from './types';

function formatLimit(value: number | undefined, suffix = ''): string {
  if (value === undefined) return '-';
  if (value < 0) return 'Unlimited';
  return `${value.toLocaleString()}${suffix}`;
}

function formatFeatureLabel(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function PricingScreen() {
  const [tiers, setTiers] = useState<PricingTier[]>([]);
  const [addOns, setAddOns] = useState<PricingAddOn[]>([]);
  const [division, setDivision] = useState<'dapps' | 'enterprise' | 'govt'>('dapps');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchJson<unknown>('/api/pricing');
    if (!res.ok) {
      setError(res.error || 'Could not load live pricing catalog.');
      setTiers([]);
      setAddOns([]);
    } else {
      setTiers(extractArray<PricingTier>(res.data, ['tiers', 'plans', 'items', 'data']));
      setAddOns(extractArray<PricingAddOn>(res.data, ['addOns', 'addons']));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = tiers.filter((t) => !t.division || t.division.toLowerCase() === division);
  const visibleAddOns = addOns.filter((a) => {
    const d = (a.division || '').toLowerCase();
    return d === division || (division === 'dapps' && d === 'dapps_pay_per_use');
  });

  return (
    <div className="st-page">
      <header className="cs-public-header">
        <Link href="/" style={{ textDecoration: 'none' }}>
          <BrandMark subtitle="Pricing" />
        </Link>
        <PrimaryTopNav />
        <div className="cs-row">
          <ThemeToggle />
          <ProfileMenu />
        </div>
      </header>

      <main className="st-main">
        <div className="cs-between" style={{ alignItems: 'flex-end' }}>
          <div style={{ maxWidth: 640 }}>
            <h1 className="st-h1">Transparent USD Pricing</h1>
            <p style={{ fontSize: 14, color: 'var(--on-surface-variant)', marginTop: 4 }}>
              Switch divisions below to compare monthly dApps subscriptions and one-time Enterprise or Government licenses.
            </p>
          </div>
          <div role="group" aria-label="Division pricing" className="st-segmented">
            <button type="button" className={`st-seg-btn${division === 'dapps' ? ' active' : ''}`} onClick={() => setDivision('dapps')}>
              dApps (Monthly)
            </button>
            <button type="button" className={`st-seg-btn${division === 'enterprise' ? ' active' : ''}`} onClick={() => setDivision('enterprise')}>
              Enterprise (One-Time)
            </button>
            <button type="button" className={`st-seg-btn${division === 'govt' ? ' active' : ''}`} onClick={() => setDivision('govt')}>
              Government (One-Time)
            </button>
          </div>
        </div>

        {error ? <ErrorBanner message={error} onRetry={load} /> : null}

        {loading ? (
          <LoadingState message="Loading live pricing tiers..." />
        ) : visible.length === 0 ? (
          <EmptyState icon="payments" title="No pricing tiers returned" description="No tiers are currently published for this division by Cerulea APIs." />
        ) : (
          <>
          <section className={division === 'govt' ? '' : 'st-grid-3'} style={division === 'govt' ? { maxWidth: 460 } : undefined}>
            {visible.map((tier) => (
              <article
                key={tier.id}
                className={`st-card${tier.highlighted ? ' st-card-selected-plain' : ''}`}
                style={{ borderColor: division === 'govt' ? '#30B700' : undefined, borderWidth: division === 'govt' ? 2 : undefined }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="cs-between">
                    <h2 className="st-title-lg">{tier.name}</h2>
                    {tier.highlighted ? <StatusBadge label="Recommended" tone="primary" /> : null}
                  </div>
                  <p className="st-h1 tabular-nums">
                    {tier.priceUsd !== undefined ? `$${tier.priceUsd.toLocaleString()}` : '-'}
                    {tier.interval ? (
                      <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--on-surface-variant)' }}>
                        /{tier.interval}
                      </span>
                    ) : null}
                  </p>
                  {tier.summary ? (
                    <p style={{ fontSize: 13, color: 'var(--on-surface-variant)' }}>{tier.summary}</p>
                  ) : null}
                  {tier.limits ? (
                    <div className="st-card-inner" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 12px', fontSize: 12 }}>
                      <div>
                        <span className="cs-help">Validators</span>
                        <div className="tabular-nums" style={{ fontWeight: 600 }}>{formatLimit(tier.limits.validators)}</div>
                      </div>
                      <div>
                        <span className="cs-help">Seats</span>
                        <div className="tabular-nums" style={{ fontWeight: 600 }}>{formatLimit(tier.limits.seats)}</div>
                      </div>
                      <div>
                        <span className="cs-help">Projects</span>
                        <div className="tabular-nums" style={{ fontWeight: 600 }}>{formatLimit(tier.limits.projects)}</div>
                      </div>
                      <div>
                        <span className="cs-help">Storage</span>
                        <div className="tabular-nums" style={{ fontWeight: 600 }}>{formatLimit(tier.limits.storageGb, ' GB')}</div>
                      </div>
                      <div>
                        <span className="cs-help">Tx / Month</span>
                        <div className="tabular-nums" style={{ fontWeight: 600 }}>{formatLimit(tier.limits.transactionsPerMonth)}</div>
                      </div>
                      <div>
                        <span className="cs-help">Audit Retention</span>
                        <div className="tabular-nums" style={{ fontWeight: 600 }}>{formatLimit(tier.limits.auditRetentionDays, ' days')}</div>
                      </div>
                      <div>
                        <span className="cs-help">Access Keys</span>
                        <div className="tabular-nums" style={{ fontWeight: 600 }}>{formatLimit(tier.limits.accessKeys)}</div>
                      </div>
                      <div>
                        <span className="cs-help">RTO / RPO</span>
                        <div className="tabular-nums" style={{ fontWeight: 600 }}>
                          {tier.rtoMinutes !== undefined && tier.rpoMinutes !== undefined
                            ? `${tier.rtoMinutes}m / ${tier.rpoMinutes}m`
                            : '-'}
                        </div>
                      </div>
                    </div>
                  ) : null}
                  {tier.features?.length ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                      {tier.features.map((f) => (
                        <span
                          key={f}
                          className="st-status-pill"
                          style={{ background: 'var(--surface-container)', color: 'var(--on-surface)', fontSize: 11 }}
                        >
                          {formatFeatureLabel(f)}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
                <Link href={`/checkout?plan=${encodeURIComponent(tier.id)}`} className="st-btn-full st-btn-blue">
                  Select {tier.name}
                </Link>
              </article>
            ))}
          </section>

          {!loading && visibleAddOns.length > 0 ? (
            <section style={{ marginTop: 32, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="cs-between">
                <h2 className="st-title-lg">Available Add-ons</h2>
                <span className="cs-help tabular-nums">{visibleAddOns.length} add-ons</span>
              </div>
              <div className="st-grid-3">
                {visibleAddOns.map((addon) => (
                  <div key={addon.id} className="st-card" style={{ padding: 16, gap: 6 }}>
                    <div className="cs-between">
                      <span style={{ fontWeight: 600, fontSize: 13 }}>{addon.name}</span>
                      <span className="font-mono tabular-nums" style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)' }}>
                        {addon.priceUsd !== undefined ? `$${addon.priceUsd.toLocaleString()}` : '-'}
                        {addon.interval ? `/${addon.interval}` : ''}
                      </span>
                    </div>
                    {addon.monthlyFeeUsd ? (
                      <span className="cs-help">Plus ${addon.monthlyFeeUsd}/month ongoing fee</span>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>
          ) : null}
          </>
        )}
      </main>
    </div>
  );
}
