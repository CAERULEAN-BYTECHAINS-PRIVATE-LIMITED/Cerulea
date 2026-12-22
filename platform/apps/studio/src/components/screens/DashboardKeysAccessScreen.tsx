'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { EmptyState, ErrorBanner, LoadingState, Modal, StatusBadge, statusTone } from './SharedStates';
import { extractArray, fetchJson, formatDate } from './api';
import type { ApiKeySummary } from './types';

export function DashboardKeysAccessScreen() {
  const [keys, setKeys] = useState<ApiKeySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [issuedSecret, setIssuedSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchJson<unknown>('/api/keys');
    if (!res.ok) {
      setError(res.error || 'Could not load access keys.');
      setKeys([]);
    } else {
      setKeys(extractArray<ApiKeySummary>(res.data, ['keys', 'items', 'data']));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    const res = await fetchJson<{ secret?: string; key?: string }>('/api/keys', {
      method: 'POST',
      body: JSON.stringify({ name: newName.trim() }),
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Could not generate access key.');
      return;
    }
    setIssuedSecret(res.data?.secret || res.data?.key || null);
    setNewName('');
    await load();
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="cs-between">
        <h1 className="st-h1">Workspace Access & Signing Keys</h1>
        <div className="cs-row">
          <button type="button" className="st-btn-outline" onClick={load}>Refresh</button>
          <button type="button" className="st-btn-primary" onClick={() => { setIssuedSecret(null); setShowCreate(true); }}>
            Generate Key
          </button>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      {loading ? (
        <LoadingState />
      ) : keys.length === 0 ? (
        <EmptyState icon="key" title="No access keys issued" description="Generate a key for authenticated API access." />
      ) : (
        <section className="cs-table-wrap">
          <table className="cs-table">
            <thead>
              <tr>
                <th>Key Name</th>
                <th>Prefix</th>
                <th>Scopes</th>
                <th>Status</th>
                <th>Last Used</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {keys.map((k) => (
                <tr key={k.id}>
                  <td style={{ fontWeight: 600 }}>{k.name}</td>
                  <td className="font-mono">{k.prefix || '-'}</td>
                  <td className="font-mono">{k.scopes?.length ? k.scopes.join(', ') : '-'}</td>
                  <td><StatusBadge label={k.status || '-'} tone={statusTone(k.status)} /></td>
                  <td className="tabular-nums">{formatDate(k.lastUsedAt)}</td>
                  <td className="tabular-nums">{formatDate(k.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {showCreate ? (
        <Modal title="Generate Access Key" onClose={() => setShowCreate(false)}>
          {issuedSecret ? (
            <div className="cs-stack-sm">
              <p className="cs-help">Copy this one-time secret now. It will not be shown again.</p>
              <div className="st-card-inner font-mono" style={{ fontSize: 12, wordBreak: 'break-all' }}>
                {issuedSecret}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="st-btn-primary" onClick={() => setShowCreate(false)}>Done</button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleCreate} className="cs-stack-sm">
              <label className="cs-field">
                <span className="cs-label">Key Name</span>
                <input
                  className="cs-input"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. audit-exporter"
                  required
                />
              </label>
              <div className="cs-row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
                <button type="button" className="st-btn-outline" onClick={() => setShowCreate(false)}>Cancel</button>
                <button type="submit" className="st-btn-primary" disabled={busy}>
                  {busy ? 'Generating...' : 'Create Key'}
                </button>
              </div>
            </form>
          )}
        </Modal>
      ) : null}
    </div>
  );
}
