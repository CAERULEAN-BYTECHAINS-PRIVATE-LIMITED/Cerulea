'use client';

import React from 'react';
import Link from 'next/link';
import { CERULEA_THEMES } from '../../../../packages/ui-tokens/src/index';
import { tDashboard, type DashboardMessageKey } from '../lib/i18n';
import { DASHBOARD_PANELS } from '../lib/panels';
import { DashboardSignInView, useDashboardAuth } from './DashboardAuthProvider';

export default function DashboardIndexClient() {
  const { token, themeMode, toggleTheme, signOut } = useDashboardAuth();
  const tokens = CERULEA_THEMES[themeMode];

  if (!token) {
    return <DashboardSignInView />;
  }

  return (
    <div style={{ minHeight: '100vh', background: tokens.background, color: tokens.textPrimary }}>
      <header style={{ borderBottom: `1px solid ${tokens.border}`, background: tokens.surface }}>
        <div
          style={{
            maxWidth: 1440,
            margin: '0 auto',
            padding: '1.25rem clamp(1.25rem, 3vw, 2.5rem)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div>
            <h1 style={{ color: tokens.accent, margin: 0, fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em' }}>
              {tDashboard('dashboard.title')}
            </h1>
            <p style={{ color: tokens.textSecondary, margin: '0.35rem 0 0', fontSize: 14 }}>
              {tDashboard('dashboard.subtitle')}
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <button
              type="button"
              onClick={toggleTheme}
              style={{ padding: '0.45rem 0.85rem', borderRadius: 6, border: `1px solid ${tokens.border}`, background: tokens.background, color: tokens.textPrimary, cursor: 'pointer', fontSize: 13 }}
            >
              {tDashboard('dashboard.theme.toggle')} ({themeMode})
            </button>
            <button
              type="button"
              onClick={signOut}
              style={{ padding: '0.45rem 0.85rem', borderRadius: 6, border: `1px solid ${tokens.border}`, background: tokens.background, color: tokens.textPrimary, cursor: 'pointer', fontSize: 13 }}
            >
              {tDashboard('dashboard.signOut')}
            </button>
          </div>
        </div>
      </header>

      <main style={{ maxWidth: 1440, margin: '0 auto', padding: '1.75rem clamp(1.25rem, 3vw, 2.5rem) 3rem' }}>
        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))', gap: '1rem' }}>
          {DASHBOARD_PANELS.map((panel, idx) => {
            const labelKey = `dashboard.panel.${panel.id}.label` as DashboardMessageKey;
            const summaryKey = `dashboard.panel.${panel.id}.summary` as DashboardMessageKey;
            return (
              <Link
                key={panel.id}
                href={`/panels/${panel.id}`}
                style={{
                  display: 'block',
                  padding: '1.25rem',
                  border: `1px solid ${tokens.border}`,
                  borderRadius: 12,
                  textDecoration: 'none',
                  color: tokens.textPrimary,
                  background: tokens.surface,
                }}
              >
                <div style={{ fontSize: 12, color: tokens.accent, fontWeight: 700, letterSpacing: '0.04em' }}>
                  {tDashboard('dashboard.panelIndex')} {idx + 1}
                </div>
                <div style={{ fontSize: 18, fontWeight: 700, marginTop: 6 }}>{tDashboard(labelKey)}</div>
                <p style={{ fontSize: 14, color: tokens.textSecondary, margin: '0.4rem 0 0' }}>
                  {tDashboard(summaryKey)}
                </p>
              </Link>
            );
          })}
        </section>
      </main>
    </div>
  );
}
