'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { EmptyState, ErrorBanner, LoadingState, StatusBadge, statusTone } from './SharedStates';
import { extractArray, fetchJson, formatDate } from './api';
import type { SupportTicket } from './types';

export function AdminBillingSupportLimitsScreen({
  title = 'Platform Billing, Support Queue & Limits',
}: {
  title?: string;
}) {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchJson<unknown>('/api/support');
    if (!res.ok) {
      setError(res.error || 'Could not load support queue.');
      setTickets([]);
    } else {
      setTickets(extractArray<SupportTicket>(res.data, ['tickets', 'items', 'data']));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="cs-between">
        <h1 className="st-h1" style={{ color: '#CDE5FF' }}>{title}</h1>
        <button type="button" className="st-btn-outline" onClick={load}>Refresh</button>
      </div>

      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <section className="st-card" style={{ gap: 14 }}>
        <div className="cs-between">
          <h2 className="st-title-lg">Support Requests Queue</h2>
          <StatusBadge label={`${tickets.length} Open`} tone="primary" />
        </div>

        {loading ? (
          <LoadingState />
        ) : tickets.length === 0 ? (
          <EmptyState icon="support_agent" title="No open support requests" />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {tickets.map((t) => (
              <div key={t.id} className="st-card-inner" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <span style={{ fontSize: 13, fontWeight: 600, display: 'block' }}>{t.id} - {t.subject}</span>
                  <span className="cs-help">{t.workspace || '-'} | {formatDate(t.updatedAt || t.createdAt)}</span>
                </div>
                <StatusBadge label={t.status || '-'} tone={statusTone(t.status)} />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
