'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { tDashboard, type DashboardMessageKey } from '../../lib/i18n';
import { DASHBOARD_PANELS } from '../../lib/panels';
import { EmptyState, StatCard } from './SharedStates';
import { PANEL_ICONS } from './types';

export default function PanelIndexScreen() {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return DASHBOARD_PANELS;
    return DASHBOARD_PANELS.filter((panel) => {
      const label = tDashboard(`dashboard.panel.${panel.id}.label` as DashboardMessageKey).toLowerCase();
      const summary = tDashboard(`dashboard.panel.${panel.id}.summary` as DashboardMessageKey).toLowerCase();
      return label.includes(q) || summary.includes(q) || panel.endpoint.toLowerCase().includes(q) || panel.id.includes(q);
    });
  }, [query]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="dsh-stats-grid">
        <StatCard label="Operational panels" value={String(DASHBOARD_PANELS.length)} hint="DSH-001 index order" icon="grid_view" tone="primary" />
        <StatCard label="Data source" value="Cerulea APIs" hint="Zero browser storage" icon="api" tone="success" />
        <StatCard label="Visible results" value={String(filtered.length)} hint={query.trim() ? 'Filtered view' : 'All panels shown'} icon="filter_list" tone="primary" />
      </div>

      <div className="dsh-toolbar">
        <div style={{ position: 'relative', flex: '1 1 320px', maxWidth: 460 }}>
          <span
            className="material-symbols-outlined"
            style={{
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              fontSize: 18,
              color: 'var(--on-surface-variant)',
              pointerEvents: 'none',
            }}
            aria-hidden="true"
          >
            search
          </span>
          <input
            className="dsh-input"
            type="search"
            aria-label="Filter dashboard panels"
            placeholder="Filter by panel name, summary, or API path"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ paddingLeft: 38 }}
          />
        </div>
        {query && (
          <button type="button" className="dsh-btn" onClick={() => setQuery('')}>
            Clear filter
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState message="No dashboard panels match that filter." />
      ) : (
        <section className="dsh-grid-panel-index" aria-label="Operational panels">
          {filtered.map((panel) => {
            const idx = DASHBOARD_PANELS.findIndex((p) => p.id === panel.id);
            const labelKey = `dashboard.panel.${panel.id}.label` as DashboardMessageKey;
            const summaryKey = `dashboard.panel.${panel.id}.summary` as DashboardMessageKey;
            return (
              <Link key={panel.id} href={`/panels/${panel.id}`} className="dsh-panel-tile">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="dsh-toolbar">
                    <span className="dsh-badge dsh-badge-primary font-mono" style={{ fontSize: 11 }}>
                      {tDashboard('dashboard.panelIndex')} {idx + 1}
                    </span>
                    <span className="material-symbols-outlined" style={{ color: 'var(--primary)', fontSize: 20 }} aria-hidden="true">
                      {PANEL_ICONS[panel.id]}
                    </span>
                  </div>
                  <div style={{ fontFamily: "'Red Hat Text', sans-serif", fontSize: 18, fontWeight: 600, color: 'var(--on-surface)' }}>
                    {tDashboard(labelKey)}
                  </div>
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--on-surface-variant)' }}>
                    {tDashboard(summaryKey)}
                  </p>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 8, borderTop: '1px solid var(--outline-variant)' }}>
                  <code className="dsh-code-inline" style={{ fontSize: 11 }}>{panel.endpoint}</code>
                  <span className="material-symbols-outlined" style={{ fontSize: 16, color: 'var(--primary)' }} aria-hidden="true">
                    arrow_forward
                  </span>
                </div>
              </Link>
            );
          })}
        </section>
      )}
    </div>
  );
}
