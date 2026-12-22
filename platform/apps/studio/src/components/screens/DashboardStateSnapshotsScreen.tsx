'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { EmptyState, ErrorBanner, LoadingState, StatusBadge, statusTone } from './SharedStates';
import { extractArray, fetchJson, formatDate, formatShortHash } from './api';
import type { SnapshotRecord } from './types';

export function DashboardStateSnapshotsScreen() {
  const [rows, setRows] = useState<SnapshotRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchJson<unknown>('/api/snapshots');
    if (!res.ok) {
      setError(res.error || 'Could not load state snapshots.');
      setRows([]);
    } else {
      setRows(extractArray<SnapshotRecord>(res.data, ['snapshots', 'checkpoints', 'items', 'data']));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div className="cs-between">
        <div>
          <h1 className="st-h1">State Snapshots ({rows.length} Checkpoints)</h1>
          <p className="cs-help">Content-addressed immutable checkpoints. Checkpoints cannot be deleted.</p>
        </div>
        <button type="button" className="st-btn-outline" onClick={load}>Refresh</button>
      </div>

      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      {loading ? (
        <LoadingState />
      ) : rows.length === 0 ? (
        <EmptyState icon="history" title="No snapshots captured yet" description="Immutable checkpoints appear here as projects snapshot their state." />
      ) : (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {rows.map((s) => (
            <article key={s.id} className="st-card" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <h2 className="st-title-lg" style={{ fontSize: 16 }}>{s.label || s.id}</h2>
                <p className="font-mono cs-help">
                  Root: {formatShortHash(s.stateRoot)} | Height: {s.blockHeight !== undefined ? `#${s.blockHeight}` : '-'} | {formatDate(s.createdAt)}
                </p>
              </div>
              <StatusBadge label={s.status || '-'} tone={statusTone(s.status)} />
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
