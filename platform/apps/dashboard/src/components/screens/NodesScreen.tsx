'use client';

import React, { useState } from 'react';
import { tDashboard } from '../../lib/i18n';
import { requestDashboard } from '../../lib/panels';
import { ActionNotice, DataTableFrame, EmptyState, SectionCard, StatCard, StatusBadge } from './SharedStates';
import { displayValue, type DashboardScreenProps } from './types';

export default function NodesScreen({ data, token, deploymentId, onRefresh }: DashboardScreenProps) {
  const nodes = (data.nodes ?? []) as Array<Record<string, unknown>>;
  const [busy, setBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  const provisionNode = async () => {
    if (!deploymentId) return;
    setBusy(true);
    setActionMsg(null);
    try {
      const res = await requestDashboard(`/api/deployments/${encodeURIComponent(deploymentId)}/nodes`, {
        method: 'POST',
        accessToken: token,
        body: {},
      });
      setActionMsg(
        res.ok
          ? { text: 'Node provisioned.' }
          : { text: res.error?.message ?? 'Provision failed.', isError: true },
      );
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const decommissionNode = async (nodeId: string) => {
    if (!deploymentId) return;
    setBusy(true);
    setActionMsg(null);
    try {
      const res = await requestDashboard(
        `/api/deployments/${encodeURIComponent(deploymentId)}/nodes/${encodeURIComponent(nodeId)}`,
        { method: 'DELETE', accessToken: token },
      );
      setActionMsg(
        res.ok
          ? { text: `Node ${nodeId} decommissioned.` }
          : { text: res.error?.message ?? 'Decommission failed.', isError: true },
      );
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const runningCount = nodes.filter((n) => ['running', 'active', 'healthy'].includes(String(n.status ?? '').toLowerCase())).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="dsh-stats-grid">
        <StatCard label="Total nodes" value={String(nodes.length)} hint={deploymentId ? `Deployment: ${deploymentId}` : 'Live node view'} icon="dns" tone="primary" />
        <StatCard label="Running" value={String(runningCount)} hint="Active processes" icon="check_circle" tone="success" />
      </div>

      {actionMsg && <ActionNotice message={actionMsg.text} isError={actionMsg.isError} />}

      <SectionCard
        title="Node processes"
        subtitle={deploymentId ? `${tDashboard('dashboard.deployment.label')}: ${deploymentId}` : 'Per node state, resources, peers, and runtime version.'}
        action={
          deploymentId ? (
            <button type="button" className="dsh-btn dsh-btn-primary" disabled={busy} onClick={() => { void provisionNode(); }}>
              <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">add</span>
              <span>{tDashboard('dashboard.nodes.provision')}</span>
            </button>
          ) : undefined
        }
      >
        {nodes.length === 0 ? (
          <EmptyState />
        ) : (
          <DataTableFrame>
            <table className="dsh-table">
              <thead>
                <tr>
                  <th>Node ID</th>
                  <th>Role</th>
                  <th>Chain</th>
                  <th>{tDashboard('dashboard.col.status')}</th>
                  <th>Height</th>
                  <th>Peers</th>
                  <th>Version</th>
                  <th>{tDashboard('dashboard.col.action')}</th>
                </tr>
              </thead>
              <tbody>
                {nodes.map((n) => {
                  const id = String(n.id);
                  return (
                    <tr key={id}>
                      <td><code className="dsh-code-inline">{id}</code></td>
                      <td>{displayValue(n.role)}</td>
                      <td>{displayValue(n.chain)}</td>
                      <td>{n.status ? <StatusBadge status={n.status} /> : '-'}</td>
                      <td className="tabular-nums">{n.finalizedHeight !== undefined ? `#${String(n.finalizedHeight)}` : '-'}</td>
                      <td className="tabular-nums">{displayValue(n.peers)}</td>
                      <td className="font-mono">{displayValue(n.version)}</td>
                      <td>
                        {deploymentId && !n.isLiveNode && (
                          <button
                            type="button"
                            className="dsh-btn dsh-btn-danger"
                            disabled={busy}
                            onClick={() => { void decommissionNode(id); }}
                          >
                            {tDashboard('dashboard.nodes.decommission')}
                          </button>
                        )}
                      </td>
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
