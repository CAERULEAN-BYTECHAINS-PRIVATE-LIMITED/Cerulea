'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { EmptyState, ErrorBanner, LoadingState, Modal } from './SharedStates';
import { extractArray, fetchJson } from './api';
import type { IntegrationRecord } from './types';

export interface AttestationPolicyModel {
  signers: number;
  roles: string[];
  credentials: string[];
}

export interface OracleFeedModel {
  id: string;
  target: string;
  recordType: string;
  refreshMillis: number;
  summary: string;
}

export interface BridgeEndpointModel {
  id: string;
  network: string;
  direction: 'inbound' | 'outbound' | 'both';
  collection: string;
  summary: string;
}

export interface ExternalTriggerModel {
  id: string;
  action: string;
  summary: string;
}

export interface IntegrationConfigModel {
  providerId: string;
  category?: string;
  environment: 'test' | 'live';
  enabled: boolean;
  /** External secret reference only. Raw credentials are never stored in the Blueprint. */
  credentialRef?: string;
  attestationRequired?: boolean;
  attestation?: AttestationPolicyModel;
  feed?: OracleFeedModel;
  bridge?: BridgeEndpointModel;
  externalTrigger?: ExternalTriggerModel;
}

function toSnake(val: string): string {
  return val.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
}

export function Step5IntegrationsScreen({
  selectedProviders = [],
  integrationConfigs = [],
  collections = [],
  onChangeProviders,
  onChangeConfigs,
  onNext,
  onPrev,
}: {
  selectedProviders?: string[];
  integrationConfigs?: IntegrationConfigModel[];
  collections?: string[];
  onChangeProviders: (ids: string[]) => void;
  onChangeConfigs?: (configs: IntegrationConfigModel[]) => void;
  onNext?: () => void;
  onPrev?: () => void;
}) {
  const [providers, setProviders] = useState<IntegrationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [activeId, setActiveId] = useState<string | null>(null);
  // Transient secret used only for live connection testing; never persisted to Blueprint.
  const [transientKey, setTransientKey] = useState('');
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

  const activeConfig: IntegrationConfigModel = active
    ? integrationConfigs.find((c) => c.providerId === active.id) || {
        providerId: active.id,
        category: active.category,
        environment: 'test',
        enabled,
      }
    : { providerId: '', environment: 'test', enabled: false };

  const upsertConfig = (patch: Partial<IntegrationConfigModel>) => {
    if (!active) return;
    const nextItem: IntegrationConfigModel = {
      ...activeConfig,
      ...patch,
      providerId: active.id,
      category: active.category,
    };
    const exists = integrationConfigs.some((c) => c.providerId === active.id);
    const nextList = exists
      ? integrationConfigs.map((c) => (c.providerId === active.id ? nextItem : c))
      : [...integrationConfigs, nextItem];
    onChangeConfigs?.(nextList);
  };

  const toggleEnabled = (id: string) => {
    const nextEnabled = !selectedProviders.includes(id);
    onChangeProviders(
      nextEnabled ? [...selectedProviders, id] : selectedProviders.filter((x) => x !== id),
    );
    upsertConfig({ enabled: nextEnabled });
  };

  async function testConnection() {
    if (!active) return;
    setTestResult('Testing connection...');
    const res = await fetchJson('/api/integrations/test', {
      method: 'POST',
      body: JSON.stringify({
        provider: active.id,
        environment: activeConfig.environment === 'live' ? 'production' : 'sandbox',
      }),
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
            <p className="cs-help">Oracle feeds, bridge endpoints, external triggers, attestation policies, and provider references. Raw credentials are withheld from the Blueprint (BLP-014).</p>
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
                    onClick={() => { setActiveId(p.id); setTestResult(null); setTransientKey(''); }}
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

          <section className="st-pane-right" style={{ justifyContent: 'flex-start', padding: 24, overflowY: 'auto', gap: 16 }}>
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
                  <select
                    className="cs-select"
                    value={activeConfig.environment}
                    onChange={(e) => upsertConfig({ environment: e.target.value as 'test' | 'live' })}
                  >
                    <option value="test">Test (Sandbox)</option>
                    <option value="live">Live (Production)</option>
                  </select>
                </label>

                <label className="cs-field">
                  <span className="cs-label">External Credential Reference (stored in Blueprint)</span>
                  <input
                    className="cs-input font-mono"
                    value={activeConfig.credentialRef || ''}
                    onChange={(e) => upsertConfig({ credentialRef: e.target.value.trim() || undefined })}
                    placeholder="e.g. vault_oracle_api_key"
                  />
                </label>

                <label className="cs-field">
                  <span className="cs-label">Transient Test Key (NOT saved to Blueprint)</span>
                  <input
                    type="password"
                    className="cs-input font-mono"
                    value={transientKey}
                    onChange={(e) => setTransientKey(e.target.value)}
                    placeholder="Used only for Test Connection; never stored"
                  />
                </label>

                <div className="cs-row">
                  <button type="button" className="st-btn-primary" onClick={testConnection}>Test Connection</button>
                  {testResult ? <span style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>{testResult}</span> : null}
                </div>

                <div className="st-card-inner" style={{ gap: 8 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(activeConfig.attestationRequired)}
                      onChange={(e) =>
                        upsertConfig({
                          attestationRequired: e.target.checked,
                          attestation: e.target.checked
                            ? activeConfig.attestation || { signers: 1, roles: [], credentials: [] }
                            : undefined,
                        })
                      }
                    />
                    Require Attestation (signers, roles, credentials)
                  </label>
                  {activeConfig.attestationRequired ? (
                    <div className="st-grid-3" style={{ gap: 8 }}>
                      <label className="cs-field">
                        <span className="cs-label">Min Signers</span>
                        <input
                          type="number"
                          min={1}
                          className="cs-input"
                          value={activeConfig.attestation?.signers ?? 1}
                          onChange={(e) =>
                            upsertConfig({
                              attestation: {
                                signers: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                                roles: activeConfig.attestation?.roles || [],
                                credentials: activeConfig.attestation?.credentials || [],
                              },
                            })
                          }
                        />
                      </label>
                      <label className="cs-field">
                        <span className="cs-label">Signer Roles</span>
                        <input
                          className="cs-input font-mono"
                          placeholder="oracle_signer"
                          value={(activeConfig.attestation?.roles || []).join(', ')}
                          onChange={(e) =>
                            upsertConfig({
                              attestation: {
                                signers: activeConfig.attestation?.signers ?? 1,
                                roles: e.target.value.split(',').map(toSnake).filter(Boolean),
                                credentials: activeConfig.attestation?.credentials || [],
                              },
                            })
                          }
                        />
                      </label>
                      <label className="cs-field">
                        <span className="cs-label">Credentials</span>
                        <input
                          className="cs-input font-mono"
                          placeholder="optional"
                          value={(activeConfig.attestation?.credentials || []).join(', ')}
                          onChange={(e) =>
                            upsertConfig({
                              attestation: {
                                signers: activeConfig.attestation?.signers ?? 1,
                                roles: activeConfig.attestation?.roles || [],
                                credentials: e.target.value.split(',').map(toSnake).filter(Boolean),
                              },
                            })
                          }
                        />
                      </label>
                    </div>
                  ) : null}
                </div>

                <div className="st-card-inner" style={{ gap: 8 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(activeConfig.feed)}
                      onChange={(e) =>
                        upsertConfig({
                          feed: e.target.checked
                            ? { id: `${toSnake(active.id)}_feed`, target: collections[0] || '', recordType: '', refreshMillis: 60000, summary: '' }
                            : undefined,
                        })
                      }
                    />
                    Oracle Feed
                  </label>
                  {activeConfig.feed ? (
                    <div className="st-grid-2" style={{ gap: 8 }}>
                      <input className="cs-input font-mono" placeholder="Feed ID" value={activeConfig.feed.id} onChange={(e) => upsertConfig({ feed: { ...activeConfig.feed!, id: e.target.value } })} />
                      <input className="cs-input font-mono" placeholder="Target collection" value={activeConfig.feed.target} onChange={(e) => upsertConfig({ feed: { ...activeConfig.feed!, target: e.target.value } })} />
                      <input className="cs-input font-mono" placeholder="Record type" value={activeConfig.feed.recordType} onChange={(e) => upsertConfig({ feed: { ...activeConfig.feed!, recordType: e.target.value } })} />
                      <input type="number" min={1} className="cs-input" placeholder="Refresh (ms)" value={activeConfig.feed.refreshMillis} onChange={(e) => upsertConfig({ feed: { ...activeConfig.feed!, refreshMillis: Math.max(1, Math.floor(Number(e.target.value) || 0)) } })} />
                      <input className="cs-input" style={{ gridColumn: '1 / -1' }} placeholder="Oracle feed summary" value={activeConfig.feed.summary} onChange={(e) => upsertConfig({ feed: { ...activeConfig.feed!, summary: e.target.value } })} />
                    </div>
                  ) : null}
                </div>

                <div className="st-card-inner" style={{ gap: 8 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(activeConfig.bridge)}
                      onChange={(e) =>
                        upsertConfig({
                          bridge: e.target.checked
                            ? { id: `${toSnake(active.id)}_bridge`, network: '', direction: 'inbound', collection: collections[0] || '', summary: '' }
                            : undefined,
                        })
                      }
                    />
                    Bridge Endpoint
                  </label>
                  {activeConfig.bridge ? (
                    <div className="st-grid-2" style={{ gap: 8 }}>
                      <input className="cs-input font-mono" placeholder="Bridge ID" value={activeConfig.bridge.id} onChange={(e) => upsertConfig({ bridge: { ...activeConfig.bridge!, id: e.target.value } })} />
                      <input className="cs-input font-mono" placeholder="Remote network" value={activeConfig.bridge.network} onChange={(e) => upsertConfig({ bridge: { ...activeConfig.bridge!, network: e.target.value } })} />
                      <select className="cs-select" value={activeConfig.bridge.direction} onChange={(e) => upsertConfig({ bridge: { ...activeConfig.bridge!, direction: e.target.value as BridgeEndpointModel['direction'] } })}>
                        <option value="inbound">Inbound</option>
                        <option value="outbound">Outbound</option>
                        <option value="both">Both ways</option>
                      </select>
                      <input className="cs-input font-mono" placeholder="Collection" value={activeConfig.bridge.collection} onChange={(e) => upsertConfig({ bridge: { ...activeConfig.bridge!, collection: e.target.value } })} />
                      <input className="cs-input" style={{ gridColumn: '1 / -1' }} placeholder="Bridge summary" value={activeConfig.bridge.summary} onChange={(e) => upsertConfig({ bridge: { ...activeConfig.bridge!, summary: e.target.value } })} />
                    </div>
                  ) : null}
                </div>

                <div className="st-card-inner" style={{ gap: 8 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(activeConfig.externalTrigger)}
                      onChange={(e) =>
                        upsertConfig({
                          externalTrigger: e.target.checked
                            ? { id: `${toSnake(active.id)}_trigger`, action: '', summary: '' }
                            : undefined,
                        })
                      }
                    />
                    External Trigger
                  </label>
                  {activeConfig.externalTrigger ? (
                    <div className="st-grid-2" style={{ gap: 8 }}>
                      <input className="cs-input font-mono" placeholder="Trigger ID" value={activeConfig.externalTrigger.id} onChange={(e) => upsertConfig({ externalTrigger: { ...activeConfig.externalTrigger!, id: e.target.value } })} />
                      <input className="cs-input font-mono" placeholder="Target action" value={activeConfig.externalTrigger.action} onChange={(e) => upsertConfig({ externalTrigger: { ...activeConfig.externalTrigger!, action: e.target.value } })} />
                      <input className="cs-input" style={{ gridColumn: '1 / -1' }} placeholder="Trigger summary" value={activeConfig.externalTrigger.summary} onChange={(e) => upsertConfig({ externalTrigger: { ...activeConfig.externalTrigger!, summary: e.target.value } })} />
                    </div>
                  ) : null}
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
            Select providers from the live catalogue, attach an external credential reference (never a raw secret), and optionally declare Oracle feeds, bridge endpoints, external triggers, and attestation signer requirements.
          </p>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" className="st-btn-primary" onClick={() => setShowGuide(false)}>Close</button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
