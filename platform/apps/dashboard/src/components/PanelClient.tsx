'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { tDashboard, type DashboardMessageKey } from '../lib/i18n';
import { DASHBOARD_PANELS, fetchDashboardEndpoint } from '../lib/panels';
import { DashboardSignInView, useDashboardAuth } from './DashboardAuthProvider';
import DashboardShell from './DashboardShell';
import { PANEL_SCREEN_COMPONENTS } from './screens';
import { EmptyState, ErrorState, LoadingState } from './screens/SharedStates';

type PanelDef = (typeof DASHBOARD_PANELS)[number];

export default function PanelClient({ panel }: { panel: PanelDef }) {
  const { token, setToken } = useDashboardAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; fix: string } | null>(null);
  const [data, setData] = useState<Record<string, unknown>>({});

  const [workspaces, setWorkspaces] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string>('');
  const [deployments, setDeployments] = useState<Array<{ id: string; status: string }>>([]);
  const [selectedDeploymentId, setSelectedDeploymentId] = useState<string>('');

  const loadPanel = useCallback(async () => {
    if (!token) {
      setData({});
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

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
      const [liveRes, depNodesRes, sRes] = await Promise.all([
        fetchDashboardEndpoint<Record<string, unknown>>('/api/explorer/nodes', token),
        activeDepId
          ? fetchDashboardEndpoint<Record<string, unknown>>(`/api/deployments/${encodeURIComponent(activeDepId)}/nodes`, token)
          : Promise.resolve({ ok: true, data: { nodes: [] }, error: undefined as { message: string; fix: string } | undefined }),
        fetchDashboardEndpoint<Record<string, unknown>>('/api/explorer/stats', token),
      ]);
      const liveNodes = Array.isArray(liveRes.data?.nodes) ? (liveRes.data.nodes as Array<Record<string, unknown>>) : [];
      const depNodes = Array.isArray(depNodesRes.data?.nodes) ? (depNodesRes.data.nodes as Array<Record<string, unknown>>) : [];
      if (!liveRes.ok && !depNodesRes.ok) {
        setError(liveRes.error ?? depNodesRes.error ?? { message: 'Failed to load Nodes.', fix: 'Click Read again.' });
      } else {
        setData({ nodes: [...liveNodes, ...depNodes], stats: sRes.data ?? {} });
      }
    } else if (panel.id === 'consensus') {
      const [sRes, bRes] = await Promise.all([
        fetchDashboardEndpoint<Record<string, unknown>>('/api/explorer/stats', token),
        fetchDashboardEndpoint<Record<string, unknown>>('/api/explorer/blocks', token),
      ]);
      setData({ stats: sRes.data ?? {}, blocks: bRes.data?.blocks ?? [] });
    } else if (panel.id === 'workflows') {
      const [pRes, eRes, txRes] = await Promise.all([
        fetchDashboardEndpoint<Record<string, unknown>>('/api/projects', token),
        activeDepId
          ? fetchDashboardEndpoint<Record<string, unknown>>(`/api/deployments/${encodeURIComponent(activeDepId)}/events`, token)
          : Promise.resolve({ ok: true, data: { events: [] } }),
        fetchDashboardEndpoint<Record<string, unknown>>('/api/explorer/transactions?limit=15', token),
      ]);
      setData({ projects: pRes.data?.projects ?? [], events: eRes.data?.events ?? [], transactions: txRes.data?.transactions ?? [] });
    } else if (panel.id === 'interfaces') {
      const [mRes, tRes, sRes, descRes] = await Promise.all([
        activeDepId
          ? fetchDashboardEndpoint<Record<string, unknown>>(`/api/deployments/${encodeURIComponent(activeDepId)}/metrics`, token)
          : Promise.resolve({ ok: true, data: {} }),
        fetchDashboardEndpoint<Record<string, unknown>>('/api/explorer/transactions', token),
        fetchDashboardEndpoint<Record<string, unknown>>('/api/explorer/stats', token),
        activeDepId
          ? fetchDashboardEndpoint<Record<string, unknown>>(`/api/v1/deployments/${encodeURIComponent(activeDepId)}/description`, token)
          : Promise.resolve({ ok: true, data: {} }),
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
      const [pRes, migRes, snapRes, ctrRes] = await Promise.all([
        fetchDashboardEndpoint<Record<string, unknown>>('/api/projects', token),
        activeDepId
          ? fetchDashboardEndpoint<Record<string, unknown>>(`/api/deployments/${encodeURIComponent(activeDepId)}/migrations`, token)
          : Promise.resolve({ ok: true, data: { migrations: [] } }),
        activeDepId
          ? fetchDashboardEndpoint<Record<string, unknown>>(`/api/deployments/${encodeURIComponent(activeDepId)}/snapshots`, token)
          : Promise.resolve({ ok: true, data: { snapshots: [] } }),
        fetchDashboardEndpoint<Record<string, unknown>>('/api/explorer/contracts', token),
      ]);
      setData({
        projects: pRes.data?.projects ?? [],
        migrations: migRes.data?.migrations ?? [],
        snapshots: snapRes.data?.snapshots ?? [],
        contracts: ctrRes.data?.items ?? [],
      });
    } else if (panel.id === 'billing') {
      const wsQuery = activeWsId ? `?workspaceId=${encodeURIComponent(activeWsId)}` : '';
      const [subRes, invRes, usageRes, quotaRes, catRes, pmRes] = await Promise.all([
        fetchDashboardEndpoint<Record<string, unknown>>(`/api/billing/subscription${wsQuery}`, token),
        fetchDashboardEndpoint<Record<string, unknown>>(`/api/billing/invoices${wsQuery}`, token),
        activeWsId
          ? fetchDashboardEndpoint<Record<string, unknown>>(`/api/workspaces/${encodeURIComponent(activeWsId)}/usage`, token)
          : Promise.resolve({ ok: true, data: {} as Record<string, unknown> }),
        activeWsId
          ? fetchDashboardEndpoint<Record<string, unknown>>(`/api/workspaces/${encodeURIComponent(activeWsId)}/quotas`, token)
          : Promise.resolve({ ok: true, data: {} as Record<string, unknown> }),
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

  const ActiveScreen = PANEL_SCREEN_COMPONENTS[panel.id];

  return (
    <DashboardShell
      activePanelId={panel.id}
      title={tDashboard(labelKey)}
      subtitle={tDashboard(summaryKey)}
      workspaces={workspaces}
      selectedWorkspaceId={selectedWorkspaceId}
      onWorkspaceChange={setSelectedWorkspaceId}
      deployments={deployments}
      selectedDeploymentId={selectedDeploymentId}
      onDeploymentChange={setSelectedDeploymentId}
      onRefresh={() => { void loadPanel(); }}
    >
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error.message} fix={error.fix} onRetry={() => { void loadPanel(); }} />
      ) : workspaces.length === 0 ? (
        <EmptyState message={tDashboard('dashboard.workspace.empty')} />
      ) : (
        <ActiveScreen
          data={data}
          token={token}
          workspaceId={selectedWorkspaceId}
          deploymentId={selectedDeploymentId}
          onRefresh={() => { void loadPanel(); }}
        />
      )}
    </DashboardShell>
  );
}
