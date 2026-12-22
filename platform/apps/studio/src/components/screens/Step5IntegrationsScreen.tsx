'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { EmptyState, ErrorBanner, LoadingState, Modal } from './SharedStates';
import { extractArray, fetchJson } from './api';
import type { IntegrationRecord } from './types';

export function Step5IntegrationsScreen({
  selectedProviders = [],
  onChangeProviders,
  onNext,
  onPrev,
}: {
  selectedProviders?: string[];
  onChangeProviders: (ids: string[]) => void;
  onNext?: () => void;
  onPrev?: () => void;
}) {
  const [providers, setProviders] = useState<IntegrationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [env, setEnv] = useState<'sandbox' | 'production'>('sandbox');
  const [apiKey, setApiKey] = useState('');
  const [testResult, setTestResult] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchJson<unknown>('/api/integrations');
    if (!res.ok) {
      setError(res.error || 'Could not load integrations from Cerulea APIs.');
      setProviders([]);
    } else {
      const list = extractArray<IntegrationRecord>(res.data, ['providers', 'integrations', 'items', 'data']);
      setProviders(list);
      if (list.length > 0 && !activeId) setActiveId(list[0].id);
    }
    setLoading(false);
  }, [activeId]);

  useEffect(() => {
    void load();
  }, [load]);

  const categories = ['All', ...Array.from(new Set(providers.map((p) => p.category).filter(Boolean) as string[]))];
  const visible = activeCategory === 'All' ? providers : providers.filter((p) => p.category === activeCategory);
  const active = visible.find((p) => p.id === activeId) || visible[0] || null;
  const enabled = active ? selectedProviders.includes(active.id) : false;

  const toggleEnabled = (id: string) => {
    onChangeProviders(
      selectedProviders.includes(id)
        ? selectedProviders.filter((x) => x !== id)
        : [...selectedProviders, id],
    );
  };

  async function testConnection() {
    if (!active) return;
    setTestResult('Testing connection...');
    const res = await fetchJson('/api/integrations/test', {
      method: 'POST',
      body: JSON.stringify({ provider: active.id, environment: env }),
    });
    if (!res.ok) {
      setTestResult(res.error || 'Verification failed.');
    } else {
      setTestResult('Connection verified (200 OK).');
    }
  }

  return (
    <div className="st-studio-main">
      <section className="st-studio-bar">
        <div className="st-studio-bar-row">
          <div>
            <h1 className="st-h2">Step 5: Integrations ({providers.length} Providers)</h1>
            <p className="cs-help">Connect payments, identity, storage, and webhooks from the live provider catalogue.</p>
          </div>
          <button type="button" className="st-btn-outline" onClick={() => setShowGuide(true)}>Setup Guide</button>
        </div>
      </section>

      {error ? (
        <div style={{ padding: '12px 24px' }}>
          <ErrorBanner message={error} onRetry={load} />
        </div>
      ) : null}

      {loading ? (
        <div style={{ padding: 24 }}><LoadingState message="Loading integration providers..." /></div>
      ) : providers.length === 0 ? (
        <div style={{ padding: 24 }}><EmptyState icon="extension" title="No integration providers returned" /></div>
      ) : (
        <div className="st-3pane">
          <aside className="st-pane-side">
            <span className="cs-help" style={{ fontWeight: 600 }}>Categories ({categories.length - 1})</span>
            {categories.map((cat) => {
              const count = cat === 'All' ? providers.length : providers.filter((p) => p.category === cat).length;
              const isAct = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`st-studio-step-item${isAct ? ' active' : ''}`}
                  style={{ justifyContent: 'space-between' }}
                >
                  <span style={{ fontSize: 12, fontWeight: 600 }}>{cat}</span>
                  <span className="tabular-nums" style={{ fontSize: 11 }}>{count}</span>
                </button>
              );
            })}
          </aside>

          <section className="st-pane-side" style={{ background: 'var(--surface)' }}>
            <span className="cs-help" style={{ fontWeight: 600 }}>{activeCategory} Providers</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, overflowY: 'auto', maxHeight: 500 }}>
              {visible.map((p) => {
                const isSel = active?.id === p.id;
                const isEn = selectedProviders.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => { setActiveId(p.id); setTestResult(null); }}
                    className={`st-mode-card${isSel ? ' selected' : ''}`}
                    style={{ padding: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      <span className="st-icon-box st-icon-box-sm" style={{ width: 32, height: 32, background: isSel ? '#004AAD' : 'var(--surface-container)', color: isSel ? '#FFFFFF' : 'var(--on-surface)', fontWeight: 700, fontSize: 13 }}>
                        {(p.name || p.id).slice(0, 1).toUpperCase()}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600 }} className="cs-truncate">{p.name}</div>
                        <div style={{ fontSize: 11, color: isEn ? 'var(--success-dark)' : 'var(--on-surface-variant)' }}>
                          {isEn ? 'Connected' : 'Available'}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="st-pane-right" style={{ justifyContent: 'flex-start', padding: 24 }}>
            {!active ? (
              <p className="cs-help">Select a provider to inspect its connection details.</p>
            ) : (
              <>
                <div className="cs-between">
                  <h2 className="st-title-lg">{active.name}</h2>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600 }}>
                    <input type="checkbox" checked={enabled} onChange={() => toggleEnabled(active.id)} />
                    <span>Enabled</span>
                  </label>
                </div>

                <label className="cs-field">
                  <span className="cs-label">Environment</span>
                  <select className="cs-select" value={env} onChange={(e) => setEnv(e.target.value as 'sandbox' | 'production')}>
                    <option value="sandbox">Sandbox (Test)</option>
                    <option value="production">Production (Live)</option>
                  </select>
                </label>

                <label className="cs-field">
                  <span className="cs-label">Secret API Key</span>
                  <input
                    type="password"
                    className="cs-input font-mono"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder="Enter provider secret key"
                  />
                </label>

                <div className="cs-row">
                  <button type="button" className="st-btn-primary" onClick={testConnection}>Test Connection</button>
                  {testResult ? <span style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>{testResult}</span> : null}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      <footer className="st-l1-dock">
        {onPrev ? <button type="button" className="st-btn-outline" onClick={onPrev}>Back</button> : <span />}
        {onNext ? <button type="button" className="st-btn-primary" onClick={onNext}>Next: Interface Builder</button> : null}
      </footer>

      {showGuide ? (
        <Modal title="Integration Setup Guide" onClose={() => setShowGuide(false)}>
          <p style={{ fontSize: 14, color: 'var(--on-surface-variant)', marginBottom: 16 }}>
            Enter a provider sandbox key, run Test Connection, and promote to Production during Step 6B verification.
          </p>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" className="st-btn-primary" onClick={() => setShowGuide(false)}>Close</button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
