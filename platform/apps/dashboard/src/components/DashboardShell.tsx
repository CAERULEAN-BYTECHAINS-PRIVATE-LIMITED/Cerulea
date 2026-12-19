'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { tDashboard, type DashboardMessageKey } from '../lib/i18n';
import { DASHBOARD_PANELS, type DashboardPanelId } from '../lib/panels';
import { useDashboardAuth } from './DashboardAuthProvider';
import { CeruleaLogoMark } from './screens/SharedStates';
import { PANEL_GROUPS, PANEL_ICONS } from './screens/types';

interface DashboardShellProps {
  activePanelId?: DashboardPanelId | 'index';
  title: string;
  subtitle?: string;
  workspaces?: Array<{ id: string; name: string }>;
  selectedWorkspaceId?: string;
  onWorkspaceChange?: (id: string) => void;
  deployments?: Array<{ id: string; status: string }>;
  selectedDeploymentId?: string;
  onDeploymentChange?: (id: string) => void;
  onRefresh?: () => void;
  children: React.ReactNode;
}

export default function DashboardShell({
  activePanelId = 'index',
  title,
  subtitle,
  workspaces = [],
  selectedWorkspaceId = '',
  onWorkspaceChange,
  deployments = [],
  selectedDeploymentId = '',
  onDeploymentChange,
  onRefresh,
  children,
}: DashboardShellProps) {
  const { themeMode, toggleTheme, signOut } = useDashboardAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="dsh-shell">
      <div
        className={`dsh-sidebar-backdrop${sidebarOpen ? ' is-open' : ''}`}
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />

      <aside className={`dsh-sidebar${sidebarOpen ? ' is-open' : ''}`} aria-label="Console navigation">
        <div className="dsh-sidebar-head">
          <Link href="/" className="dsh-brand" onClick={() => setSidebarOpen(false)}>
            <CeruleaLogoMark />
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <span className="dsh-brand-title">Cerulea</span>
              <span className="dsh-brand-sub">Operations Console</span>
            </div>
          </Link>
        </div>

        <nav className="dsh-sidebar-nav" aria-label="Dashboard panels">
          <div className="dsh-nav-group">
            <Link
              href="/"
              className="dsh-nav-link"
              aria-current={activePanelId === 'index' ? 'page' : undefined}
              onClick={() => setSidebarOpen(false)}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">grid_view</span>
              <span>Panel Index</span>
            </Link>
          </div>

          {PANEL_GROUPS.map((group) => (
            <div key={group.label} className="dsh-nav-group">
              <span className="dsh-nav-group-label">{group.label}</span>
              {group.ids.map((id) => {
                const panel = DASHBOARD_PANELS.find((p) => p.id === id);
                if (!panel) return null;
                const labelKey = `dashboard.panel.${panel.id}.label` as DashboardMessageKey;
                return (
                  <Link
                    key={panel.id}
                    href={`/panels/${panel.id}`}
                    className="dsh-nav-link"
                    aria-current={activePanelId === panel.id ? 'page' : undefined}
                    onClick={() => setSidebarOpen(false)}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
                      {PANEL_ICONS[panel.id]}
                    </span>
                    <span>{tDashboard(labelKey)}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="dsh-sidebar-foot">
          <span className="font-mono" style={{ fontSize: 11 }}>DSH-001..014</span>
          <span className="dsh-badge dsh-badge-primary" style={{ fontSize: 11, padding: '2px 8px' }}>
            Live API
          </span>
        </div>
      </aside>

      <div className="dsh-main-column">
        <header className="dsh-topbar">
          <div className="dsh-topbar-left">
            <button
              type="button"
              className="dsh-btn dsh-btn-icon dsh-mobile-menu-btn"
              aria-label="Open navigation menu"
              onClick={() => setSidebarOpen((prev) => !prev)}
            >
              <span className="material-symbols-outlined" aria-hidden="true">menu</span>
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', minWidth: 0 }}>
              {workspaces.length > 0 && onWorkspaceChange && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--on-surface-variant)' }}>
                  <span>{tDashboard('dashboard.workspace.label')}</span>
                  <select
                    className="dsh-select-compact"
                    value={selectedWorkspaceId}
                    onChange={(e) => onWorkspaceChange(e.target.value)}
                  >
                    {workspaces.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                </label>
              )}

              {deployments.length > 0 && onDeploymentChange && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--on-surface-variant)' }}>
                  <span>{tDashboard('dashboard.deployment.label')}</span>
                  <select
                    className="dsh-select-compact"
                    value={selectedDeploymentId}
                    onChange={(e) => onDeploymentChange(e.target.value)}
                  >
                    {deployments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.id} ({d.status})
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </div>

          <div className="dsh-topbar-right">
            {onRefresh && (
              <button
                type="button"
                className="dsh-btn dsh-btn-icon"
                aria-label="Refresh live panel data"
                title="Refresh live panel data"
                onClick={onRefresh}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">refresh</span>
              </button>
            )}
            <button
              type="button"
              className="dsh-btn dsh-btn-icon"
              aria-label={`Toggle theme (${themeMode})`}
              title={`Toggle theme (${themeMode})`}
              onClick={toggleTheme}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
                {themeMode === 'dark' ? 'light_mode' : 'dark_mode'}
              </span>
            </button>
            <button type="button" className="dsh-btn" onClick={signOut}>
              <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">logout</span>
              <span>{tDashboard('dashboard.signOut')}</span>
            </button>
          </div>
        </header>

        <main className="dsh-content">
          <div className="dsh-page-header">
            <div style={{ minWidth: 0 }}>
              <h1 className="dsh-page-title">{title}</h1>
              {subtitle && <p className="dsh-page-subtitle">{subtitle}</p>}
            </div>
            <div className="dsh-badge dsh-badge-success">
              <span className="dsh-dot" style={{ background: 'currentColor' }} aria-hidden="true" />
              <span>Cerulea APIs</span>
            </div>
          </div>

          {children}
        </main>
      </div>
    </div>
  );
}
