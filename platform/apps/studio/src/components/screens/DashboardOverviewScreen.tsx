'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { EmptyState, ErrorBanner, LoadingState, StatusBadge, statusTone } from './SharedStates';
import { extractArray, fetchJson } from './api';
import { useLiveChainStream } from './useLiveChainStream';
import type { ProjectSummary } from './types';

interface OverviewPayload {
  projects?: ProjectSummary[];
  deployments?: Array<{ id: string; status?: string }>;
  recentProjects?: ProjectSummary[];
}

export function DashboardOverviewScreen() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [deployments, setDeployments] = useState<Array<{ id: string; status?: string }>>([]);
  const [nodes, setNodes] = useState<Array<{ id: string; status?: string; bestHeight?: number; finalizedHeight?: number }>>([]);
  const [networks, setNetworks] = useState<Array<{ id: string; status?: string }>>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    const [ovRes, prRes, ndRes, nwRes] = await Promise.all([
      fetchJson<OverviewPayload>('/api/dashboard/overview'),
      fetchJson<unknown>('/api/projects'),
      fetchJson<unknown>('/api/explorer/nodes'),
      fetchJson<unknown>('/api/dashboard/networks'),
    ]);
    if (ovRes.status === 401 || prRes.status === 401 || nwRes.status === 401) {
      window.location.assign('/api/auth/force-signout?next=%2Fauth%2Flogin%3Fnext%3D%2Fdashboard');
      return;
    }
    if (!ovRes.ok && !prRes.ok) {
      setError(ovRes.error || prRes.error || 'Could not load dashboard overview.');
    }
    setProjects(extractArray<ProjectSummary>(prRes.data, ['projects', 'items', 'data']));
    setDeployments(ovRes.data?.deployments || []);
    setNodes(extractArray<{ id: string; status?: string; bestHeight?: number; finalizedHeight?: number }>(ndRes.data, ['nodes', 'items', 'data']));
    setNetworks(extractArray<{ id: string; status?: string }>(nwRes.data, ['networks', 'items', 'data']));
    if (!silent) setLoading(false);
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  useLiveChainStream(() => {
    void load(true);
  });

  const deployedProjectIds = new Set(
    deployments
      .filter((d) => ['deployed', 'live', 'active'].includes((d.status || '').toLowerCase()))
      .map((d) => String((d as { projectId?: string }).projectId || ''))
      .filter(Boolean),
  );
  const visibleProjects = projects
    .filter((p) => (p.status || '').toLowerCase() !== 'closed')
    .map((p) =>
      deployedProjectIds.has(p.id) && !['live', 'active', 'deployed'].includes((p.status || '').toLowerCase())
        ? { ...p, status: 'deployed' }
        : p,
    );
  const liveCount = visibleProjects.filter((p) => ['live', 'active', 'deployed'].includes((p.status || '').toLowerCase())).length;
  const draftCount = visibleProjects.filter((p) => (p.status || 'draft').toLowerCase() === 'draft').length;
  const failedDeployments = deployments.filter((d) => ['failed', 'error'].includes((d.status || '').toLowerCase())).length;
  const filtered = visibleProjects.filter((p) => (p.name || '').toLowerCase().includes(query.trim().toLowerCase()));
  const latestBlock = nodes[0]?.bestHeight ?? nodes[0]?.finalizedHeight;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <section className="cs-between">
        <div>
          <span style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>Workspace Overview</span>
          <h1 className="st-h1">Cerulea Dashboard</h1>
        </div>
        <div className="cs-row">
          <span className="st-status-pill" style={{ background: nodes.length > 0 ? '#145D00' : 'var(--surface-container)', color: nodes.length > 0 ? '#FFFFFF' : 'var(--on-surface)' }}>
            {nodes.length > 0 ? `Node Connected (${nodes.length})` : 'No Live Node'}
          </span>
          <button type="button" className="st-btn-outline" onClick={() => void load(false)}>Refresh</button>
          <Link href="/studio?new=1" className="st-btn-primary">+ New Project</Link>
        </div>
      </section>

      {error ? <ErrorBanner message={error} onRetry={() => void load(false)} /> : null}

      <section aria-label="Workspace metrics" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 14 }}>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Projects</span>
          <span className="st-h2 tabular-nums">{visibleProjects.length}</span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Live</span>
          <span className="st-h2 tabular-nums" style={{ color: 'var(--success-dark)' }}>{liveCount}</span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Drafts</span>
          <span className="st-h2 tabular-nums">{draftCount}</span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Chains</span>
          <span className="st-h2 tabular-nums">{networks.length}</span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 4 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Latest Block</span>
          <span className="st-h2 tabular-nums">{latestBlock !== undefined ? `#${latestBlock}` : '-'}</span>
        </div>
      </section>

      <section className="st-grid-12">
        <div className="st-card st-col-8" style={{ gap: 16 }}>
          <div className="cs-between">
            <h2 className="st-title-lg">Recent Projects</h2>
            <input
              type="search"
              className="cs-input"
              style={{ maxWidth: 240, padding: '6px 12px', fontSize: 12 }}
              placeholder="Search projects..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          {loading ? (
            <LoadingState />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon="folder_open"
              title="No projects found"
              description="Create a project in Cerulea Studio to see it listed here."
              action={<Link href="/studio?new=1" className="st-btn-primary">Create Project</Link>}
            />
          ) : (
            <div className="cs-table-wrap">
              <table className="cs-table">
                <thead>
                  <tr>
                    <th>Project</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.slice(0, 8).map((p) => (
                    <tr key={p.id}>
                      <td style={{ fontWeight: 600 }}>{p.name}</td>
                      <td>{p.division || '-'}</td>
                      <td><StatusBadge label={p.status || '-'} tone={statusTone(p.status)} /></td>
                      <td>
                        <Link href={`/studio?project=${encodeURIComponent(p.id)}`} style={{ color: 'var(--primary)', fontWeight: 600, fontSize: 12, textDecoration: 'none' }}>
                          Open
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <aside className="st-col-4" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="st-card" style={{ gap: 10 }}>
            <h2 className="st-title-lg" style={{ fontSize: 16 }}>Platform Health & Attention</h2>
            <div className="st-card-inner" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 12 }}>Nodes Online</span>
              <span style={{ fontSize: 12, fontWeight: 600, color: nodes.length > 0 ? 'var(--success-dark)' : 'var(--on-surface-variant)' }}>
                {nodes.length}
              </span>
            </div>
            <div className="st-card-inner" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', background: failedDeployments > 0 ? 'var(--error-container)' : 'var(--surface-low)', color: failedDeployments > 0 ? 'var(--on-error-container)' : 'var(--on-surface)' }}>
              <span style={{ fontSize: 12 }}>{failedDeployments} failed deployments</span>
              <Link href="/dashboard/versions" style={{ fontSize: 12, fontWeight: 600, color: 'inherit' }}>View</Link>
            </div>
          </div>

          <div className="st-card" style={{ gap: 8 }}>
            <h2 className="st-title-lg" style={{ fontSize: 16 }}>Quick Access</h2>
            <Link href="/dashboard/networks" className="cs-nav-item">
              <span className="material-symbols-outlined">lan</span>
              <span>Networks ({networks.length})</span>
            </Link>
            <Link href="/dashboard/nodes" className="cs-nav-item">
              <span className="material-symbols-outlined">dns</span>
              <span>Validator Nodes ({nodes.length})</span>
            </Link>
            <Link href="/dashboard/keys" className="cs-nav-item">
              <span className="material-symbols-outlined">key</span>
              <span>Keys & Access</span>
            </Link>
          </div>
        </aside>
      </section>
    </div>
  );
}
