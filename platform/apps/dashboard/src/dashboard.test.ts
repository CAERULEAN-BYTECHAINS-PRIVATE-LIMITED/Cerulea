import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DashboardAuthProvider, DashboardSignInView } from './components/DashboardAuthProvider';
import { PANEL_SCREEN_COMPONENTS } from './components/screens';
import { tDashboard } from './lib/i18n';
import { DASHBOARD_PANELS, formatAuditCsv, getApisBaseUrl } from './lib/panels';

describe('Cerulea Dashboard', () => {
  it('exposes all 15 panels in exact DSH-001 order with non-empty summaries', () => {
    expect(DASHBOARD_PANELS.map((p) => p.id)).toEqual([
      'overview',
      'networks',
      'nodes',
      'validators',
      'consensus',
      'data',
      'workflows',
      'governance',
      'interfaces',
      'keys',
      'audit',
      'security',
      'versions',
      'billing',
      'support',
    ]);
    for (const p of DASHBOARD_PANELS) {
      expect(p.label.length).toBeGreaterThan(0);
      expect(p.summary.length).toBeGreaterThan(0);
      expect(p.endpoint.startsWith('/api/')).toBe(true);
    }
  });

  it('resolves i18n message keys cleanly with English fallback (DSH-014)', () => {
    expect(tDashboard('dashboard.title', 'en')).toBe('Cerulea Dashboard');
    expect(tDashboard('dashboard.retry', 'hi')).toBe('Read again');
    expect(tDashboard('dashboard.panel.billing.label', 'es')).toBe('Billing');
    expect(tDashboard('dashboard.keys.rotate', 'fr')).toBe('Rotate');
    expect(tDashboard('dashboard.keys.copy', 'hi')).toBe('Copy');
    expect(tDashboard('dashboard.panelIndex', 'es')).toBe('PANEL');
  });

  it('formats audit log rows into escaped CSV for export (DSH-010)', () => {
    const csv = formatAuditCsv([
      {
        id: 'aud_1',
        actorId: 'usr_1',
        action: 'auth.login',
        outcome: 'allowed, "2fa"',
        ipAddress: '127.0.0.1',
        createdAt: '2026-12-07T00:00:00Z',
      },
    ]);
    const lines = csv.split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe('id,actorId,action,outcome,ipAddress,createdAt');
    expect(lines[1]).toContain('"allowed, ""2fa"""');
  });

  it('renders the external 2FA sign-in gate cleanly (DSH-003)', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        DashboardAuthProvider,
        null,
        React.createElement(DashboardSignInView, null)
      )
    );
    expect(html).toContain('Sign in to Cerulea APIs');
    expect(html).toContain('Six-digit second factor code');
  });

  it('renders structured UI for every one of the 15 panels without raw JSON dumps (DSH-004..013)', () => {
    expect(getApisBaseUrl()).toMatch(/^http/);
    for (const panel of DASHBOARD_PANELS) {
      const Screen = PANEL_SCREEN_COMPONENTS[panel.id];
      const html = renderToStaticMarkup(
        React.createElement(Screen, {
          data: {},
          onRefresh: () => {},
        })
      );
      expect(html.length).toBeGreaterThan(0);
      expect(html).not.toContain('<pre');
      if (panel.id === 'networks' || panel.id === 'nodes') {
        expect(html).toContain('No live records found for this panel yet.');
      }
    }
  });
});
