'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { BrandMark, EmptyState, ErrorBanner, LoadingState, StatusBadge, ThemeToggle } from './SharedStates';
import { PrimaryTopNav, ProfileMenu } from './StudioAppShell';
import { extractArray, fetchJson } from './api';
import type { PricingTier } from './types';

export function PricingScreen() {
  const [tiers, setTiers] = useState<PricingTier[]>([]);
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
    } else {
      setTiers(extractArray<PricingTier>(res.data, ['tiers', 'plans', 'items', 'data']));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = tiers.filter((t) => !t.division || t.division.toLowerCase() === division);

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
          <section className={division === 'govt' ? '' : 'st-grid-3'} style={division === 'govt' ? { maxWidth: 460 } : undefined}>
            {visible.map((tier) => (
              <article
                key={tier.id}
                className={`st-card${tier.highlighted ? ' st-card-selected-plain' : ''}`}
                style={{ borderColor: division === 'govt' ? '#30B700' : undefined, borderWidth: division === 'govt' ? 2 : undefined }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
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
                  <p style={{ fontSize: 13, color: 'var(--on-surface-variant)' }}>{tier.summary || '-'}</p>
                  {tier.features?.length ? (
                    <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 13, color: 'var(--on-surface-variant)' }}>
                      {tier.features.map((f) => <li key={f} style={{ marginBottom: 4 }}>{f}</li>)}
                    </ul>
                  ) : null}
                </div>
                <Link href={`/checkout?plan=${encodeURIComponent(tier.id)}`} className="st-btn-full st-btn-blue">
                  Select {tier.name}
                </Link>
              </article>
            ))}
          </section>
        )}
      </main>
    </div>
  );
}
