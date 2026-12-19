'use client';

import React, { useState } from 'react';
import { tDashboard } from '../../lib/i18n';
import { requestDashboard } from '../../lib/panels';
import { ActionNotice, DataTableFrame, EmptyState, SectionCard, StatusBadge } from './SharedStates';
import { displayValue, type DashboardScreenProps } from './types';

export default function SupportScreen({ data, token, workspaceId, onRefresh }: DashboardScreenProps) {
  const requests = (data.requests ?? []) as Array<Record<string, unknown>>;
  const [supSubject, setSupSubject] = useState('');
  const [supDetails, setSupDetails] = useState('');
  const [diagBundle, setDiagBundle] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  const openRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceId) {
      setActionMsg({ text: 'Select a workspace before opening a support request.', isError: true });
      return;
    }
    const subject = supSubject.trim();
    const details = supDetails.trim();
    if (!subject || !details) {
      setActionMsg({ text: 'Enter both a subject and details for the request.', isError: true });
      return;
    }
    setBusy(true);
    setActionMsg(null);
    try {
      const res = await requestDashboard('/api/support', {
        method: 'POST',
        accessToken: token,
        body: {
          workspaceId,
          subject,
          details,
        },
      });
      if (res.ok) {
        setSupSubject('');
        setSupDetails('');
        setActionMsg({ text: 'Support request submitted.' });
      } else {
        setActionMsg({ text: res.error?.message ?? 'Failed to submit support request.', isError: true });
      }
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const generateDiag = async (id: string) => {
    setBusy(true);
    setActionMsg(null);
    try {
      const res = await requestDashboard<{ bundle?: Record<string, unknown> }>(
        `/api/support/${encodeURIComponent(id)}/diagnostics`,
        { method: 'GET', accessToken: token },
      );
      if (res.ok) {
        setDiagBundle((res.data?.bundle ?? res.data) as Record<string, unknown>);
      } else {
        setActionMsg({ text: res.error?.message ?? 'Failed to generate diagnostics.', isError: true });
      }
    } finally {
      setBusy(false);
    }
  };

  const closeRequest = async (id: string) => {
    setBusy(true);
    setActionMsg(null);
    try {
      const res = await requestDashboard(`/api/support/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        accessToken: token,
        body: { status: 'closed' },
      });
      setActionMsg(res.ok ? { text: 'Support request closed.' } : { text: res.error?.message ?? 'Failed to close request.', isError: true });
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <SectionCard title={tDashboard('dashboard.support.openRequest')} subtitle="Submit an operational request or generate a diagnostics bundle (customer records excluded).">
        <form onSubmit={(e) => { void openRequest(e); }} className="dsh-form-row">
          <input
            className="dsh-input"
            required
            style={{ flex: '1 1 220px', maxWidth: 320 }}
            value={supSubject}
            onChange={(e) => setSupSubject(e.target.value)}
            placeholder="Subject"
          />
          <input
            className="dsh-input"
            required
            style={{ flex: '2 1 280px' }}
            value={supDetails}
            onChange={(e) => setSupDetails(e.target.value)}
            placeholder="Details"
          />
          <button type="submit" className="dsh-btn dsh-btn-primary" disabled={busy}>
            <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">send</span>
            <span>{tDashboard('dashboard.support.openRequest')}</span>
          </button>
        </form>
      </SectionCard>

      {actionMsg && <ActionNotice message={actionMsg.text} isError={actionMsg.isError} />}

      {diagBundle && (
        <div className="dsh-alert" role="status">
          <span className="material-symbols-outlined" style={{ color: 'var(--primary)' }} aria-hidden="true">summarize</span>
          <div style={{ fontSize: 13 }}>
            <strong>{tDashboard('dashboard.support.diagSummary')}</strong>{' '}
            <span>
              Status: {displayValue(diagBundle.status)} · Logs:{' '}
              {Array.isArray(diagBundle.logs) ? String(diagBundle.logs.length) : '-'} lines
            </span>
          </div>
        </div>
      )}

      <SectionCard title="Support requests" subtitle="Open and closed operational tickets.">
        {requests.length === 0 ? (
          <EmptyState />
        ) : (
          <DataTableFrame>
            <table className="dsh-table">
              <thead>
                <tr>
                  <th>Subject</th>
                  <th>{tDashboard('dashboard.col.status')}</th>
                  <th>{tDashboard('dashboard.col.created')}</th>
                  <th>{tDashboard('dashboard.col.action')}</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => {
                  const id = String(r.id);
                  return (
                    <tr key={id}>
                      <td style={{ fontWeight: 500 }}>{displayValue(r.subject)}</td>
                      <td><StatusBadge status={r.status} /></td>
                      <td className="font-mono" style={{ fontSize: 12 }}>{displayValue(r.createdAt)}</td>
                      <td>
                        <div className="dsh-form-row" style={{ gap: 6 }}>
                          <button type="button" className="dsh-btn" disabled={busy} onClick={() => { void generateDiag(id); }}>
                            {tDashboard('dashboard.support.generateDiag')}
                          </button>
                          {String(r.status ?? '').toLowerCase() !== 'closed' && (
                            <button type="button" className="dsh-btn" disabled={busy} onClick={() => { void closeRequest(id); }}>
                              {tDashboard('dashboard.support.closeRequest')}
                            </button>
                          )}
                        </div>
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
