'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { EmptyState, ErrorBanner, LoadingState, Modal, StatusBadge, statusTone } from './SharedStates';
import { extractArray, fetchJson, formatDate, formatShortHash } from './api';
import type { ProjectSummary } from './types';

function isDeployedStatus(status?: string | null): boolean {
  return ['live', 'active', 'deployed'].includes((status || '').toLowerCase());
}

export function DashboardProjectsScreen() {
  const [rows, setRows] = useState<ProjectSummary[]>([]);
  const [query, setQuery] = useState('');
  const [divisionFilter, setDivisionFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [projRes, depRes] = await Promise.all([
      fetchJson<unknown>('/api/projects'),
      fetchJson<unknown>('/api/deployments'),
    ]);
    if (!projRes.ok) {
      setError(projRes.error || 'Could not load projects.');
      setRows([]);
    } else {
      const deps = extractArray<{ projectId?: string; status?: string }>(depRes.data, ['deployments', 'items', 'data']);
      const deployedIds = new Set(
        deps
          .filter((d) => ['deployed', 'live', 'active'].includes((d.status || '').toLowerCase()))
          .map((d) => String(d.projectId || ''))
          .filter(Boolean),
      );
      const list = extractArray<ProjectSummary>(projRes.data, ['projects', 'items', 'data']).map((p) => {
        const st = (p.status || '').toLowerCase();
        if (st === 'closed') return p;
        return deployedIds.has(p.id) && !isDeployedStatus(p.status) ? { ...p, status: 'deployed' } : p;
      });
      setRows(list);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    const res = await fetchJson(`/api/projects/${encodeURIComponent(deleteTarget.id)}`, {
      method: 'DELETE',
    });
    setDeleting(false);
    setDeleteTarget(null);
    if (!res.ok) {
      setError(res.error || 'Could not delete project.');
      return;
    }
    await load();
  }

  const filtered = rows.filter((p) => {
    const st = (p.status || 'draft').toLowerCase();
    const matchQ = (p.name || '').toLowerCase().includes(query.trim().toLowerCase());
    const matchDiv = divisionFilter === 'all' || (p.division || '').toLowerCase() === divisionFilter;
    const matchStatus = statusFilter === 'all' ? st !== 'closed' : st === statusFilter;
    return matchQ && matchDiv && matchStatus;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="cs-between" style={{ alignItems: 'flex-end' }}>
        <div>
          <span className="st-eyebrow">WORKSPACE</span>
          <h1 className="st-h1">Projects ({filtered.length})</h1>
        </div>
        <div className="cs-row">
          <input
            type="search"
            className="cs-input"
            style={{ width: 200, padding: '6px 12px', fontSize: 12 }}
            placeholder="Filter by name..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select aria-label="Filter type" className="cs-select" style={{ width: 'auto', padding: '6px 10px', fontSize: 12 }} value={divisionFilter} onChange={(e) => setDivisionFilter(e.target.value)}>
            <option value="all">All Types</option>
            <option value="dapps">dApps</option>
            <option value="enterprise">Enterprise</option>
            <option value="govt">Government</option>
          </select>
          <select aria-label="Filter status" className="cs-select" style={{ width: 'auto', padding: '6px 10px', fontSize: 12 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All Statuses</option>
            <option value="live">Live</option>
            <option value="draft">Draft</option>
            <option value="closed">Closed</option>
          </select>
          <Link href="/studio?new=1" className="st-btn-primary">+ New Project</Link>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      {loading ? (
        <LoadingState />
      ) : filtered.length === 0 ? (
        <EmptyState icon="folder_open" title="No projects found" description="Create a project in Studio to begin." />
      ) : (
        <section className="cs-table-wrap">
          <table className="cs-table">
            <thead>
              <tr>
                <th>Project</th>
                <th>Type</th>
                <th>Status</th>
                <th>Blueprint Hash</th>
                <th>Updated</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const canDelete = !isDeployedStatus(p.status) && (p.status || '').toLowerCase() !== 'closed';
                return (
                  <tr key={p.id}>
                    <td style={{ fontWeight: 600 }}>{p.name}</td>
                    <td>{p.division || '-'}</td>
                    <td><StatusBadge label={p.status || '-'} tone={statusTone(p.status)} /></td>
                    <td className="font-mono">{formatShortHash(p.blueprintHash || undefined)}</td>
                    <td className="tabular-nums">{formatDate(p.updatedAt || p.createdAt)}</td>
                    <td>
                      <div className="cs-row" style={{ gap: 12 }}>
                        <Link href={`/studio?project=${encodeURIComponent(p.id)}`} style={{ color: 'var(--primary)', fontWeight: 600, fontSize: 12, textDecoration: 'none' }}>
                          Open
                        </Link>
                        {canDelete ? (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(p)}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              padding: 0,
                              color: 'var(--error)',
                              fontWeight: 600,
                              fontSize: 12,
                              cursor: 'pointer',
                            }}
                          >
                            Delete
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {deleteTarget ? (
        <Modal title={`Delete "${deleteTarget.name}"?`} onClose={() => setDeleteTarget(null)}>
          <p style={{ fontSize: 14, color: 'var(--on-surface-variant)', marginBottom: 16 }}>
            This removes the undeployed draft project and its saved Blueprint history from your workspace.
          </p>
          <div className="cs-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="st-btn-outline" onClick={() => setDeleteTarget(null)}>Cancel</button>
            <button type="button" className="cs-btn cs-btn-danger" disabled={deleting} onClick={() => void handleConfirmDelete()}>
              {deleting ? 'Deleting...' : 'Delete Draft'}
            </button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
