'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CERULEA_THEMES } from '../../../../packages/ui-tokens/src/index';
import { tDashboard, type DashboardMessageKey } from '../lib/i18n';
import { DASHBOARD_PANELS, fetchDashboardEndpoint } from '../lib/panels';
import { DashboardSignInView, useDashboardAuth } from './DashboardAuthProvider';
import PanelViews from './PanelViews';

type PanelDef = (typeof DASHBOARD_PANELS)[number];

export default function PanelClient({ panel }: { panel: PanelDef }) {
  const { token, themeMode, toggleTheme, setToken, signOut } = useDashboardAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; fix: string } | null>(null);
  const [data, setData] = useState<Record<string, unknown>>({});

  const [workspaces, setWorkspaces] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string>('');
  const [deployments, setDeployments] = useState<Array<{ id: string; status: string }>>([]);
  const [selectedDeploymentId, setSelectedDeploymentId] = useState<string>('');

  const tokens = CERULEA_THEMES[themeMode];

  const loadPanel = useCallback(async () => {
    if (!token) {
      setData({});
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    // Load workspaces & deployments for workspace gate (DSH-003)
    let activeWsId = selectedWorkspaceId;
    let activeDepId = selectedDeploymentId;

    const [wsRes, depRes] = await Promise.all([
      fetchDashboardEndpoint<{ workspaces?: Array<{ id: string; name: string }> }>('/api/workspaces', token),
      fetchDashboardEndpoint<{ deployments?: Array<{ id: string; status: string }> }>('/api/deployments', token),
    ]);

    if (wsRes.status === 401 || depRes.status === 401) {
      setToken(undefined);
      setLoading(false);
      return;
    }

    const wsList = wsRes.data?.workspaces ?? [];
    const depList = depRes.data?.deployments ?? [];
    setWorkspaces(wsList);
    setDeployments(depList);
    if (!activeWsId && wsList[0]?.id) {
      activeWsId = wsList[0].id;
      setSelectedWorkspaceId(activeWsId);
    }
    if (!activeDepId && depList[0]?.id) {
      activeDepId = depList[0].id;
      setSelectedDeploymentId(activeDepId);
    }

    // Panel-specific real API calls (DSH-004..DSH-013)
    if (panel.id === 'overview') {
      const [hRes, sRes] = await Promise.all([
        fetchDashboardEndpoint<Record<string, unknown>>('/api/health', token),
        fetchDashboardEndpoint<Record<string, unknown>>('/api/explorer/stats', token),
      ]);
      if (!hRes.ok) {
        setError(hRes.error ?? { message: 'Failed to load Overview.', fix: 'Click Read again.' });
      } else {
        setData({ health: hRes.data ?? {}, stats: sRes.data ?? {}, deployments: depList });
      }
    } else if (panel.id === 'networks') {
      const sRes = await fetchDashboardEndpoint<Record<string, unknown>>('/api/explorer/stats', token);
      setData({ deployments: depList, stats: sRes.data ?? {} });
    } else if (panel.id === 'nodes') {
      const [nRes, sRes] = await Promise.all([
        activeDepId
          ? fetchDashboardEndpoint<Record<string, unknown>>(`/api/deployments/${encodeURIComponent(activeDepId)}/nodes`, token)
          : Promise.resolve({ ok: true, data: { nodes: [] }, error: undefined as { message: string; fix: string } | undefined }),
        fetchDashboardEndpoint<Record<string, unknown>>('/api/explorer/stats', token),
      ]);
      if (!nRes.ok) setError(nRes.error ?? { message: 'Failed to load Nodes.', fix: 'Click Read again.' });
      else setData({ ...(nRes.data ?? {}), stats: sRes.data ?? {} });
    } else if (panel.id === 'consensus') {
      const [sRes, bRes] = await Promise.all([
        fetchDashboardEndpoint<Record<string, unknown>>('/api/explorer/stats', token),
        fetchDashboardEndpoint<Record<string, unknown>>('/api/explorer/blocks', token),
      ]);
      setData({ stats: sRes.data ?? {}, blocks: bRes.data?.blocks ?? [] });
    } else if (panel.id === 'workflows') {
      const [pRes, eRes, txRes] = await Promise.all([
        fetchDashboardEndpoint<Record<string, unknown>>('/api/projects', token),
        activeDepId ? fetchDashboardEndpoint<Record<string, unknown>>(`/api/deployments/${encodeURIComponent(activeDepId)}/events`, token) : Promise.resolve({ ok: true, data: { events: [] } }),
        fetchDashboardEndpoint<Record<string, unknown>>('/api/explorer/transactions?limit=15', token),
      ]);
      setData({ projects: pRes.data?.projects ?? [], events: eRes.data?.events ?? [], transactions: txRes.data?.transactions ?? [] });
    } else if (panel.id === 'interfaces') {
      const [mRes, tRes, sRes, descRes] = await Promise.all([
        activeDepId ? fetchDashboardEndpoint<Record<string, unknown>>(`/api/deployments/${encodeURIComponent(activeDepId)}/metrics`, token) : Promise.resolve({ ok: true, data: {} }),
        fetchDashboardEndpoint<Record<string, unknown>>('/api/explorer/transactions', token),
        fetchDashboardEndpoint<Record<string, unknown>>('/api/explorer/stats', token),
        activeDepId ? fetchDashboardEndpoint<Record<string, unknown>>(`/api/v1/deployments/${encodeURIComponent(activeDepId)}/description`, token) : Promise.resolve({ ok: true, data: {} }),
      ]);
      setData({
        metrics: mRes.data ?? {},
        bridgeMessages: tRes.data?.bridgeMessages ?? [],
        transactions: tRes.data?.transactions ?? [],
        stats: sRes.data ?? {},
        description: descRes.data ?? {},
      });
    } else if (panel.id === 'keys') {
      if (!activeWsId) {
        setData({ keys: [] });
      } else {
        const res = await fetchDashboardEndpoint<Record<string, unknown>>(`/api/workspaces/${encodeURIComponent(activeWsId)}/keys`, token);
        if (!res.ok) setError(res.error ?? { message: 'Failed to load Keys.', fix: 'Click Read again.' });
        else setData(res.data ?? {});
      }
    } else if (panel.id === 'security') {
      const [meRes, alRes] = await Promise.all([
        fetchDashboardEndpoint<Record<string, unknown>>('/api/auth/me', token),
        fetchDashboardEndpoint<Record<string, unknown>>('/api/telemetry/alerts', token),
      ]);
      if (!meRes.ok) setError(meRes.error ?? { message: 'Failed to load Security.', fix: 'Click Read again.' });
      else setData({ user: meRes.data?.user ?? meRes.data ?? {}, alerts: alRes.data?.alerts ?? [] });
    } else if (panel.id === 'versions') {
      const [pRes, snapRes, ctrRes] = await Promise.all([
        fetchDashboardEndpoint<Record<string, unknown>>('/api/projects', token),
        activeDepId ? fetchDashboardEndpoint<Record<string, unknown>>(`/api/deployments/${encodeURIComponent(activeDepId)}/snapshots`, token) : Promise.resolve({ ok: true, data: { snapshots: [] } }),
        fetchDashboardEndpoint<Record<string, unknown>>('/api/explorer/contracts', token),
      ]);
      setData({ projects: pRes.data?.projects ?? [], snapshots: snapRes.data?.snapshots ?? [], contracts: ctrRes.data?.items ?? [] });
    } else if (panel.id === 'billing') {
      const wsQuery = activeWsId ? `?workspaceId=${encodeURIComponent(activeWsId)}` : '';
      const [subRes, invRes, usageRes, quotaRes, catRes, pmRes] = await Promise.all([
        fetchDashboardEndpoint<Record<string, unknown>>(`/api/billing/subscription${wsQuery}`, token),
        fetchDashboardEndpoint<Record<string, unknown>>(`/api/billing/invoices${wsQuery}`, token),
        activeWsId ? fetchDashboardEndpoint<Record<string, unknown>>(`/api/workspaces/${encodeURIComponent(activeWsId)}/usage`, token) : Promise.resolve({ ok: true, data: {} as Record<string, unknown> }),
        activeWsId ? fetchDashboardEndpoint<Record<string, unknown>>(`/api/workspaces/${encodeURIComponent(activeWsId)}/quotas`, token) : Promise.resolve({ ok: true, data: {} as Record<string, unknown> }),
        fetchDashboardEndpoint<Record<string, unknown>>('/api/billing/catalogue', token),
        fetchDashboardEndpoint<Record<string, unknown>>('/api/billing/payment-methods', token),
      ]);
      setData({
        subscription: subRes.data?.subscription ?? subRes.data ?? {},
        invoices: invRes.data?.invoices ?? [],
        usage: usageRes.data?.usage ?? usageRes.data ?? {},
        quotas: quotaRes.data?.quotas ?? quotaRes.data ?? {},
        catalogue: catRes.data ?? {},
        paymentMethods: pmRes.data?.paymentMethods ?? [],
      });
    } else {
      const res = await fetchDashboardEndpoint<Record<string, unknown>>(panel.endpoint, token);
      if (!res.ok) setError(res.error ?? { message: 'Failed to load panel.', fix: 'Click Read again.' });
      else setData(res.data ?? {});
    }

    setLoading(false);
  }, [panel.id, panel.endpoint, token, setToken, selectedWorkspaceId, selectedDeploymentId]);

  useEffect(() => {
    void loadPanel();
  }, [loadPanel]);

  const labelKey = `dashboard.panel.${panel.id}.label` as DashboardMessageKey;
  const summaryKey = `dashboard.panel.${panel.id}.summary` as DashboardMessageKey;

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
            padding: '1rem clamp(1.25rem, 3vw, 2.5rem)',
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.75rem',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
            <Link href="/" style={{ color: tokens.accent, textDecoration: 'none', fontWeight: 700, fontSize: 15 }}>
              ← {tDashboard('dashboard.backAll')}
            </Link>
            {token && workspaces.length > 0 && (
              <label style={{ fontSize: 13, color: tokens.textSecondary, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                {tDashboard('dashboard.workspace.label')}:
                <select
                  value={selectedWorkspaceId}
                  onChange={(e) => setSelectedWorkspaceId(e.target.value)}
                  style={{ padding: '0.3rem 0.5rem', borderRadius: 6, border: `1px solid ${tokens.border}`, background: tokens.background, color: tokens.textPrimary }}
                >
                  {workspaces.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </label>
            )}
            {token && deployments.length > 0 && (
              <label style={{ fontSize: 13, color: tokens.textSecondary, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                {tDashboard('dashboard.deployment.label')}:
                <select
                  value={selectedDeploymentId}
                  onChange={(e) => setSelectedDeploymentId(e.target.value)}
                  style={{ padding: '0.3rem 0.5rem', borderRadius: 6, border: `1px solid ${tokens.border}`, background: tokens.background, color: tokens.textPrimary }}
                >
                  {deployments.map((d) => (
                    <option key={d.id} value={d.id}>{d.id} ({d.status})</option>
                  ))}
                </select>
              </label>
            )}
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
        <h1 style={{ color: tokens.accent, margin: '0 0 0.25rem', fontSize: 24 }}>{tDashboard(labelKey)}</h1>
        <p style={{ color: tokens.textSecondary, margin: '0 0 1.5rem', fontSize: 14 }}>{tDashboard(summaryKey)}</p>

        {loading ? (
          <div style={{ padding: '1.25rem', border: `1px solid ${tokens.border}`, borderRadius: 12, background: tokens.surface }}>
            {tDashboard('dashboard.loading')}
          </div>
        ) : error ? (
          <div style={{ padding: '1.25rem', border: '1px solid #DC2626', borderRadius: 12, background: tokens.surface, color: '#DC2626' }}>
            <strong>{error.message}</strong>
            <p style={{ margin: '0.25rem 0 0.75rem' }}>{error.fix}</p>
            <button
              type="button"
              onClick={() => { void loadPanel(); }}
              style={{ padding: '0.45rem 0.85rem', borderRadius: 6, border: '1px solid #DC2626', background: tokens.background, color: '#DC2626', cursor: 'pointer' }}
            >
              {tDashboard('dashboard.retry')}
            </button>
          </div>
        ) : workspaces.length === 0 ? (
          <div style={{ padding: '1.25rem', border: `1px solid ${tokens.border}`, borderRadius: 12, background: tokens.surface, color: tokens.textSecondary }}>
            {tDashboard('dashboard.workspace.empty')}
          </div>
        ) : (
          <section style={{ padding: '1.5rem', border: `1px solid ${tokens.border}`, borderRadius: 12, background: tokens.surface }}>
            <PanelViews
              panelId={panel.id}
              data={data}
              token={token}
              workspaceId={selectedWorkspaceId}
              deploymentId={selectedDeploymentId}
              themeMode={themeMode}
              onRefresh={() => { void loadPanel(); }}
            />
          </section>
        )}
      </main>
    </div>
  );
}
