'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { BrandMark, ErrorBanner, ThemeToggle } from './SharedStates';
import { PrimaryTopNav, ProfileMenu } from './StudioAppShell';
import { fetchJson } from './api';

export function CheckoutScreen({ planId }: { planId?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [extraNodes, setExtraNodes] = useState(0);

  async function handleCheckout() {
    if (!planId) {
      setError('Select a plan from the Pricing page first.');
      return;
    }
    setBusy(true);
    setError(null);
    const res = await fetchJson<{ url?: string; checkoutUrl?: string }>('/api/billing', {
      method: 'POST',
      body: JSON.stringify({ planId, extraNodes }),
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Checkout could not be started.');
      return;
    }
    const url = res.data?.url || res.data?.checkoutUrl || null;
    if (url) {
      window.location.assign(url);
    } else {
      setError('No checkout URL was returned by the billing service.');
    }
  }

  return (
    <div className="st-page">
      <header className="cs-public-header">
        <Link href="/pricing" style={{ textDecoration: 'none' }}>
          <BrandMark subtitle="Checkout" />
        </Link>
        <PrimaryTopNav />
        <div className="cs-row">
          <ThemeToggle />
          <ProfileMenu />
        </div>
      </header>

      <main className="st-main">
        {error ? <ErrorBanner message={error} /> : null}

        <div className="st-grid-12">
          <section className="st-card st-col-7" style={{ gap: 18 }}>
            <div className="cs-between">
              <h1 className="st-h2">{planId || 'Select a Plan'}</h1>
              <span className="st-status-pill" style={{ background: 'var(--surface-container)', color: 'var(--on-surface)' }}>
                Division-Locked
              </span>
            </div>

            <div className="st-card-inner" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14 }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>Extra Validator Nodes</div>
                <div className="cs-help">Optional capacity add-on</div>
              </div>
              <div className="cs-row" style={{ gap: 10 }}>
                <button type="button" className="cs-icon-btn" onClick={() => setExtraNodes((n) => Math.max(0, n - 1))} aria-label="Decrease nodes">-</button>
                <span className="font-mono tabular-nums" style={{ minWidth: 20, textAlign: 'center', fontWeight: 600 }}>{extraNodes}</span>
                <button type="button" className="cs-icon-btn" onClick={() => setExtraNodes((n) => n + 1)} aria-label="Increase nodes">+</button>
              </div>
            </div>

            <button
              type="button"
              className="st-btn-full st-btn-blue"
              disabled={busy || !planId}
              onClick={handleCheckout}
            >
              {busy ? 'Starting checkout...' : 'Continue to Payment'}
            </button>
          </section>

          <aside className="st-col-5" style={{ padding: 24, borderRadius: 12, background: 'var(--surface-low)', border: '1px solid var(--outline-variant)', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 className="st-title-lg">Order Summary</h2>
            <div className="cs-kv-list">
              <div className="cs-kv-row">
                <span className="cs-kv-key">Selected Plan ID</span>
                <span className="cs-kv-val font-mono">{planId || '-'}</span>
              </div>
              <div className="cs-kv-row">
                <span className="cs-kv-key">Extra Validator Nodes</span>
                <span className="cs-kv-val tabular-nums">{extraNodes}</span>
              </div>
            </div>
            <p className="cs-help">Exact totals, tax, and proration are calculated by the payment provider at checkout.</p>
          </aside>
        </div>
      </main>
    </div>
  );
}
