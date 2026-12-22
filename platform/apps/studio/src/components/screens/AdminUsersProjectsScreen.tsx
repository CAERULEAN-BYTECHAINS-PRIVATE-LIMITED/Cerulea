'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { EmptyState, ErrorBanner, LoadingState, StatusBadge, statusTone } from './SharedStates';
import { extractArray, fetchJson, formatDate } from './api';
import type { AdminUserSummary, ProjectSummary } from './types';

export function AdminUsersProjectsScreen({ view = 'users' }: { view?: 'users' | 'projects' }) {
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const endpoint = view === 'users' ? '/api/admin/users' : '/api/admin/projects';
    const res = await fetchJson<unknown>(endpoint);
    if (!res.ok) {
      setError(res.error || `Could not load ${view}.`);
      setUsers([]);
      setProjects([]);
    } else if (view === 'users') {
      setUsers(extractArray<AdminUserSummary>(res.data, ['users', 'items', 'data']));
    } else {
      setProjects(extractArray<ProjectSummary>(res.data, ['projects', 'items', 'data']));
    }
    setLoading(false);
  }, [view]);

  useEffect(() => {
    void load();
  }, [load]);

  const q = query.trim().toLowerCase();
  const filteredUsers = users.filter((u) => !q || (u.email || '').toLowerCase().includes(q) || (u.name || '').toLowerCase().includes(q));
  const filteredProjects = projects.filter((p) => !q || (p.name || '').toLowerCase().includes(q) || (p.id || '').toLowerCase().includes(q));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="cs-between">
        <div>
          <h1 className="st-h1" style={{ color: '#CDE5FF' }}>
            {view === 'users' ? `Platform Users (${filteredUsers.length})` : `Projects Metadata (${filteredProjects.length})`}
          </h1>
          <p className="cs-help">
            {view === 'users'
              ? 'Read-only operator directory of registered accounts.'
              : 'Blueprint authoring is isolated to tenant workspaces (read-only metadata).'}
          </p>
        </div>
        <div className="cs-row">
          <input
            type="search"
            className="cs-input"
            style={{ width: 240 }}
            placeholder={view === 'users' ? 'Search email or name...' : 'Search project...'}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="button" className="st-btn-outline" onClick={load}>Refresh</button>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      {loading ? (
        <LoadingState />
      ) : view === 'users' ? (
        filteredUsers.length === 0 ? (
          <EmptyState icon="group" title="No users returned" />
        ) : (
          <div className="cs-table-wrap">
            <table className="cs-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Name</th>
                  <th>Role</th>
                  <th>2FA</th>
                  <th>Status</th>
                  <th>Joined</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => (
                  <tr key={u.id}>
                    <td style={{ fontWeight: 600 }}>{u.email}</td>
                    <td>{u.name || '-'}</td>
                    <td>{u.role || '-'}</td>
                    <td>{u.twoFactorEnabled ? 'Enrolled' : 'Pending'}</td>
                    <td><StatusBadge label={u.status || '-'} tone={statusTone(u.status)} /></td>
                    <td className="tabular-nums">{formatDate(u.createdAt || u.lastSignInAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : filteredProjects.length === 0 ? (
        <EmptyState icon="folder_managed" title="No projects returned" />
      ) : (
        <div className="cs-table-wrap">
          <table className="cs-table">
            <thead>
              <tr>
                <th>Project ID</th>
                <th>Name</th>
                <th>Division</th>
                <th>Status</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {filteredProjects.map((p) => (
                <tr key={p.id}>
                  <td className="font-mono">{p.id}</td>
                  <td style={{ fontWeight: 600 }}>{p.name}</td>
                  <td>{p.division || '-'}</td>
                  <td><StatusBadge label={p.status || '-'} tone={statusTone(p.status)} /></td>
                  <td className="tabular-nums">{formatDate(p.updatedAt || p.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
