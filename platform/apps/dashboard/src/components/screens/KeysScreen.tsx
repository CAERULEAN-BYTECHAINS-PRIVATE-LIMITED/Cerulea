'use client';

import React, { useState } from 'react';
import { tDashboard } from '../../lib/i18n';
import { requestDashboard } from '../../lib/panels';
import { ActionNotice, DataTableFrame, EmptyState, SectionCard, StatusBadge } from './SharedStates';
import { displayValue, type DashboardScreenProps } from './types';

export default function KeysScreen({ data, token, workspaceId, onRefresh }: DashboardScreenProps) {
  const keys = (data.keys ?? []) as Array<Record<string, unknown>>;
  const [keyName, setKeyName] = useState('');
  const [keyScope, setKeyScope] = useState('');
  const [keyRateLimit, setKeyRateLimit] = useState('');
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  const issueKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceId) return;
    const name = keyName.trim();
    const scopes = keyScope.split(',').map((s) => s.trim()).filter(Boolean);
    if (!name || scopes.length === 0) {
      setActionMsg({ text: 'Enter a key name and at least one scope.', isError: true });
      return;
    }
    const parsedRate = keyRateLimit.trim() ? Number(keyRateLimit) : undefined;
    setBusy(true);
    setActionMsg(null);
    try {
      const res = await requestDashboard<{ rawKey?: string }>(`/api/workspaces/${encodeURIComponent(workspaceId)}/keys`, {
        method: 'POST',
        accessToken: token,
        body: {
          name,
          scopes,
          ...(parsedRate !== undefined && Number.isFinite(parsedRate) ? { rateLimit: parsedRate } : {}),
        },
      });
      if (res.ok && res.data?.rawKey) {
        setCreatedSecret(res.data.rawKey);
        setKeyName('');
        setKeyScope('');
        setKeyRateLimit('');
        setActionMsg({ text: 'Access key issued.' });
      } else {
        setActionMsg({ text: res.error?.message ?? 'Failed to issue key.', isError: true });
      }
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const rotateKey = async (k: Record<string, unknown>) => {
    if (!workspaceId) return;
    setBusy(true);
    setActionMsg(null);
    try {
      await requestDashboard(`/api/workspaces/${encodeURIComponent(workspaceId)}/keys/${encodeURIComponent(String(k.id))}`, {
        method: 'DELETE',
        accessToken: token,
      });
      const res = await requestDashboard<{ rawKey?: string }>(`/api/workspaces/${encodeURIComponent(workspaceId)}/keys`, {
        method: 'POST',
        accessToken: token,
        body: {
          name: `${String(k.name)}-rotated`,
          scopes: Array.isArray(k.scopes) ? k.scopes : [],
          ...(k.rateLimit !== undefined ? { rateLimit: Number(k.rateLimit) } : {}),
        },
      });
      if (res.ok && res.data?.rawKey) {
        setCreatedSecret(res.data.rawKey);
        setActionMsg({ text: `Key ${String(k.name)} rotated.` });
      } else {
        setActionMsg({ text: res.error?.message ?? 'Rotation failed.', isError: true });
      }
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const revokeKey = async (id: string) => {
    if (!workspaceId) return;
    setBusy(true);
    setActionMsg(null);
    try {
      const res = await requestDashboard(`/api/workspaces/${encodeURIComponent(workspaceId)}/keys/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        accessToken: token,
      });
      setActionMsg(res.ok ? { text: 'Access key revoked.' } : { text: res.error?.message ?? 'Revoke failed.', isError: true });
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {workspaceId && (
        <SectionCard title={tDashboard('dashboard.keys.issue')} subtitle="Secrets are displayed once upon creation and never stored in plain text.">
          <form onSubmit={(e) => { void issueKey(e); }} className="dsh-form-row">
            <input
              className="dsh-input"
              required
              style={{ flex: '1 1 200px', maxWidth: 280 }}
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
              placeholder="Key name"
            />
            <input
              className="dsh-input"
              required
              style={{ flex: '1 1 200px', maxWidth: 280 }}
              value={keyScope}
              onChange={(e) => setKeyScope(e.target.value)}
              placeholder="Scopes (comma-separated)"
            />
            <input
              className="dsh-input tabular-nums"
              type="number"
              min={1}
              style={{ flex: '0 1 160px', maxWidth: 180 }}
              value={keyRateLimit}
              onChange={(e) => setKeyRateLimit(e.target.value)}
              placeholder="Rate limit (/min)"
            />
            <button type="submit" className="dsh-btn dsh-btn-primary" disabled={busy}>
              <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">key</span>
              <span>{tDashboard('dashboard.keys.issue')}</span>
            </button>
          </form>
        </SectionCard>
      )}

      {createdSecret && (
        <div className="dsh-alert dsh-alert-success" role="status" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <strong style={{ fontSize: 13 }}>{tDashboard('dashboard.keys.secretNotice')}</strong>
          <code className="dsh-code-inline">{createdSecret}</code>
          <button
            type="button"
            className="dsh-btn"
            onClick={() => {
              if (typeof navigator !== 'undefined' && navigator.clipboard) {
                void navigator.clipboard.writeText(createdSecret);
              }
              setCopiedSecret(true);
              window.setTimeout(() => setCopiedSecret(false), 2000);
            }}
          >
            {copiedSecret ? tDashboard('dashboard.keys.copied') : tDashboard('dashboard.keys.copy')}
          </button>
        </div>
      )}

      {actionMsg && <ActionNotice message={actionMsg.text} isError={actionMsg.isError} />}

      <SectionCard title="Workspace access keys" subtitle="Active and revoked keys with rate limits and expiry.">
        {keys.length === 0 ? (
          <EmptyState />
        ) : (
          <DataTableFrame>
            <table className="dsh-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Prefix</th>
                  <th>{tDashboard('dashboard.keys.usage')}</th>
                  <th>{tDashboard('dashboard.keys.expiry')}</th>
                  <th>{tDashboard('dashboard.col.status')}</th>
                  <th>{tDashboard('dashboard.col.action')}</th>
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => (
                  <tr key={String(k.id)}>
                    <td style={{ fontWeight: 500 }}>{displayValue(k.name)}</td>
                    <td><code className="dsh-code-inline">{displayValue(k.prefix)}</code></td>
                    <td className="tabular-nums">{k.rateLimit !== undefined ? `${String(k.rateLimit)}/min` : '-'}</td>
                    <td className="font-mono" style={{ fontSize: 12 }}>{k.expiresAt ? String(k.expiresAt) : 'No expiry'}</td>
                    <td><StatusBadge status={k.revokedAt ? 'revoked' : 'active'} label={k.revokedAt ? 'Revoked' : 'Active'} /></td>
                    <td>
                      {!k.revokedAt && workspaceId && (
                        <div className="dsh-form-row" style={{ gap: 6 }}>
                          <button type="button" className="dsh-btn" disabled={busy} onClick={() => { void rotateKey(k); }}>
                            {tDashboard('dashboard.keys.rotate')}
                          </button>
                          <button type="button" className="dsh-btn dsh-btn-danger" disabled={busy} onClick={() => { void revokeKey(String(k.id)); }}>
                            {tDashboard('dashboard.keys.revoke')}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableFrame>
        )}
      </SectionCard>
    </div>
  );
}
