'use client';

import React, { useState } from 'react';

export interface MultiOrgEntry {
  id: string;
  roles: string[];
  minimumApprovals: number;
}

export interface QuorumRuleModel {
  class: 'Routine' | 'Financial' | 'Structural' | 'Constitutional';
  thresholdPercent: number;
  minimumVoters: number;
  delayMillis: number;
}

export interface ChangeStageModel {
  id: string;
  roles: string[];
  durationMillis: number;
  summary: string;
}

export interface EconomicsState {
  usesUnitOfAccount?: boolean;
  currency?: string;
  billingModel?: 'subscription' | 'metered' | 'hybrid' | 'one-time';
  feeModel: 'sponsored' | 'flat_usd' | 'metered';
  flatFeeUsd: string;
  trialDays: string;
  meteredUnit?: string;
  meteredRate?: string;
  meteredCap?: string;
  checkoutChoice?: 'hosted' | 'invoice';
  governanceProfile: 'routine' | 'balanced' | 'strict';
  auditExportEnabled: boolean;
  dataResidencyEnabled: boolean;
  paymentProvider: string;
  quorumPercent: number;
  authorityRoles?: string[];
  authorityThresholdPercent?: number;
  authorityMinVoters?: number;
  multiOrgEnabled?: boolean;
  requiredOrganisations?: number;
  organisations?: MultiOrgEntry[];
  quorumRules?: QuorumRuleModel[];
  processStages?: ChangeStageModel[];
}

function toSnake(val: string): string {
  return val.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
}

export function Step4EconomicsScreen({
  initial,
  onSave,
  onNext,
  onPrev,
}: {
  initial?: Partial<EconomicsState>;
  onSave: (state: EconomicsState) => void;
  onNext?: () => void;
  onPrev?: () => void;
}) {
  const [tab, setTab] = useState<'revenue' | 'payments' | 'compliance' | 'governance'>('revenue');
  const [state, setState] = useState<EconomicsState>({
    usesUnitOfAccount: initial?.usesUnitOfAccount ?? false,
    currency: initial?.currency || '',
    billingModel: initial?.billingModel || 'subscription',
    feeModel: initial?.feeModel || 'flat_usd',
    flatFeeUsd: initial?.flatFeeUsd || '',
    trialDays: initial?.trialDays || '',
    meteredUnit: initial?.meteredUnit || '',
    meteredRate: initial?.meteredRate || '',
    meteredCap: initial?.meteredCap || '',
    checkoutChoice: initial?.checkoutChoice || 'hosted',
    governanceProfile: initial?.governanceProfile || 'balanced',
    auditExportEnabled: initial?.auditExportEnabled ?? true,
    dataResidencyEnabled: initial?.dataResidencyEnabled ?? true,
    paymentProvider: initial?.paymentProvider || '',
    quorumPercent: initial?.quorumPercent ?? 0,
    authorityRoles: initial?.authorityRoles || [],
    authorityThresholdPercent: initial?.authorityThresholdPercent ?? 0,
    authorityMinVoters: initial?.authorityMinVoters ?? 0,
    multiOrgEnabled: initial?.multiOrgEnabled ?? false,
    requiredOrganisations: initial?.requiredOrganisations ?? 2,
    organisations: initial?.organisations || [],
    quorumRules: initial?.quorumRules || [],
    processStages: initial?.processStages || [],
  });

  const [orgId, setOrgId] = useState('');
  const [orgRoles, setOrgRoles] = useState('');
  const [orgMinApprovals, setOrgMinApprovals] = useState('1');

  const [qClass, setQClass] = useState<QuorumRuleModel['class']>('Structural');
  const [qThreshold, setQThreshold] = useState('');
  const [qMinVoters, setQMinVoters] = useState('');
  const [qDelayMs, setQDelayMs] = useState('0');

  const [stageId, setStageId] = useState('');
  const [stageRoles, setStageRoles] = useState('');
  const [stageDurationMs, setStageDurationMs] = useState('0');
  const [stageSummary, setStageSummary] = useState('');

  const addOrg = (e: React.FormEvent) => {
    e.preventDefault();
    const id = toSnake(orgId);
    const roles = orgRoles.split(',').map(toSnake).filter(Boolean);
    const minApprovals = Math.max(1, Math.floor(Number(orgMinApprovals) || 1));
    if (!id || roles.length === 0) return;
    if ((state.organisations || []).some((o) => o.id === id)) return;
    setState((s) => ({
      ...s,
      organisations: [...(s.organisations || []), { id, roles, minimumApprovals: minApprovals }],
    }));
    setOrgId('');
    setOrgRoles('');
    setOrgMinApprovals('1');
  };

  const addQuorumRule = (e: React.FormEvent) => {
    e.preventDefault();
    const thresholdPercent = Math.max(0, Math.min(100, Math.floor(Number(qThreshold) || 0)));
    const minimumVoters = Math.max(0, Math.floor(Number(qMinVoters) || 0));
    const delayMillis = Math.max(0, Math.floor(Number(qDelayMs) || 0));
    if (thresholdPercent <= 0) return;
    setState((s) => ({
      ...s,
      quorumRules: [
        ...(s.quorumRules || []).filter((r) => r.class !== qClass),
        { class: qClass, thresholdPercent, minimumVoters, delayMillis },
      ],
    }));
    setQThreshold('');
    setQMinVoters('');
    setQDelayMs('0');
  };

  const addStage = (e: React.FormEvent) => {
    e.preventDefault();
    const id = toSnake(stageId);
    const roles = stageRoles.split(',').map(toSnake).filter(Boolean);
    const durationMillis = Math.max(0, Math.floor(Number(stageDurationMs) || 0));
    if (!id || !stageSummary.trim()) return;
    setState((s) => ({
      ...s,
      processStages: [
        ...(s.processStages || []),
        { id, roles, durationMillis, summary: stageSummary.trim() },
      ],
    }));
    setStageId('');
    setStageRoles('');
    setStageDurationMs('0');
    setStageSummary('');
  };

  return (
    <div className="st-studio-main">
      <section className="st-studio-bar" style={{ paddingBottom: 0 }}>
        <div className="st-studio-bar-row">
          <h1 className="st-h2">Step 4: Economics & Governance</h1>
          <span className="st-status-pill" style={{ background: 'var(--surface-container)', color: 'var(--on-surface)' }}>
            Fiat-only Economics (BLP-016) & Governance (BLP-015)
          </span>
        </div>
        <div role="tablist" aria-label="Economics sections" className="st-step3-tabs">
          {[
            { k: 'revenue', label: 'Revenue (Fiat)' },
            { k: 'payments', label: 'Payments' },
            { k: 'compliance', label: 'Compliance' },
            { k: 'governance', label: 'Governance & Policies' },
          ].map((item) => (
            <button
              key={item.k}
              type="button"
              role="tab"
              aria-selected={tab === item.k}
              className={`st-step3-tab${tab === item.k ? ' active' : ''}`}
              onClick={() => setTab(item.k as typeof tab)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      <div className="st-studio-content">
        {tab === 'revenue' ? (
          <section className="st-grid-2" style={{ gap: 18 }}>
            <div className="st-card" style={{ gap: 14 }}>
              <h2 className="st-title-lg">Unit of Account & Fiat Revenue (BLP-016)</h2>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={Boolean(state.usesUnitOfAccount)}
                  onChange={(e) => setState((s) => ({ ...s, usesUnitOfAccount: e.target.checked }))}
                />
                Include Economics section (omit when no unit of account is used)
              </label>
              {state.usesUnitOfAccount ? (
                <>
                  <label className="cs-field">
                    <span className="cs-label">ISO 4217 Fiat Currency (3 letters)</span>
                    <input
                      type="text"
                      maxLength={3}
                      className="cs-input font-mono"
                      value={state.currency || ''}
                      onChange={(e) => setState((s) => ({ ...s, currency: e.target.value.toUpperCase().replace(/[^A-Z]/g, '') }))}
                      placeholder="e.g. USD, INR, EUR"
                    />
                  </label>
                  <label className="cs-field">
                    <span className="cs-label">Billing Model</span>
                    <select
                      className="cs-select"
                      value={state.billingModel || 'subscription'}
                      onChange={(e) => setState((s) => ({ ...s, billingModel: e.target.value as EconomicsState['billingModel'] }))}
                    >
                      <option value="subscription">Subscription</option>
                      <option value="metered">Metered</option>
                      <option value="hybrid">Hybrid</option>
                      <option value="one-time">One-time</option>
                    </select>
                  </label>
                  <label className="cs-field">
                    <span className="cs-label">Trial Period (days)</span>
                    <input
                      type="number"
                      min={0}
                      className="cs-input tabular-nums"
                      value={state.trialDays}
                      onChange={(e) => setState((s) => ({ ...s, trialDays: e.target.value }))}
                      placeholder="0"
                    />
                  </label>
                  <label className="cs-field">
                    <span className="cs-label">Metered Unit</span>
                    <input
                      type="text"
                      className="cs-input font-mono"
                      value={state.meteredUnit || ''}
                      onChange={(e) => setState((s) => ({ ...s, meteredUnit: e.target.value }))}
                      placeholder="e.g. filing"
                    />
                  </label>
                  <label className="cs-field">
                    <span className="cs-label">Metered Rate (exact decimal)</span>
                    <input
                      type="text"
                      className="cs-input font-mono tabular-nums"
                      value={state.meteredRate || ''}
                      onChange={(e) => setState((s) => ({ ...s, meteredRate: e.target.value }))}
                      placeholder="e.g. 0.50"
                    />
                  </label>
                  <label className="cs-field">
                    <span className="cs-label">Metered Cap (per period)</span>
                    <input
                      type="number"
                      min={0}
                      className="cs-input tabular-nums"
                      value={state.meteredCap || ''}
                      onChange={(e) => setState((s) => ({ ...s, meteredCap: e.target.value }))}
                      placeholder="e.g. 10000"
                    />
                  </label>
                </>
              ) : (
                <p className="cs-help">Economics is omitted from the canonical Blueprint unless this deployment uses a fiat unit of account.</p>
              )}
            </div>

            <div className="st-card" style={{ gap: 14 }}>
              <h2 className="st-title-lg">No-Token Settlement Notice</h2>
              <p style={{ fontSize: 13, color: 'var(--on-surface-variant)' }}>
                Cerulea Blueprints carry no native token, gas, or staking fields. Revenue and payments settle strictly in declared ISO 4217 fiat currencies.
              </p>
            </div>
          </section>
        ) : null}

        {tab === 'payments' ? (
          <section className="st-card" style={{ gap: 14 }}>
            <h2 className="st-title-lg">Payment Provider & Checkout Settings</h2>
            <div className="st-grid-2" style={{ gap: 14 }}>
              <label className="cs-field">
                <span className="cs-label">Fiat Payment Provider ID</span>
                <input
                  type="text"
                  className="cs-input font-mono"
                  value={state.paymentProvider}
                  onChange={(e) => setState((s) => ({ ...s, paymentProvider: e.target.value }))}
                  placeholder="Enter provider ID (no credentials)"
                />
              </label>
              <label className="cs-field">
                <span className="cs-label">Checkout Choice</span>
                <select
                  className="cs-select"
                  value={state.checkoutChoice || 'hosted'}
                  onChange={(e) => setState((s) => ({ ...s, checkoutChoice: e.target.value as 'hosted' | 'invoice' }))}
                >
                  <option value="hosted">Hosted Checkout</option>
                  <option value="invoice">Invoice</option>
                </select>
              </label>
              <label className="cs-field">
                <span className="cs-label">Checkout Currency</span>
                <input
                  type="text"
                  className="cs-input font-mono"
                  value={state.currency || ''}
                  onChange={(e) => setState((s) => ({ ...s, currency: e.target.value.toUpperCase().replace(/[^A-Z]/g, '') }))}
                  placeholder="e.g. USD, INR, EUR"
                  maxLength={3}
                />
              </label>
            </div>
          </section>
        ) : null}

        {tab === 'compliance' ? (
          <section className="st-card" style={{ gap: 14 }}>
            <h2 className="st-title-lg">Compliance & Audit Controls</h2>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14 }}>
              <input
                type="checkbox"
                checked={state.auditExportEnabled}
                onChange={(e) => setState((s) => ({ ...s, auditExportEnabled: e.target.checked }))}
              />
              <span>Enforce immutable audit log export</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14 }}>
              <input
                type="checkbox"
                checked={state.dataResidencyEnabled}
                onChange={(e) => setState((s) => ({ ...s, dataResidencyEnabled: e.target.checked }))}
              />
              <span>Require regional data residency</span>
            </label>
          </section>
        ) : null}

        {tab === 'governance' ? (
          <section style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div className="st-card" style={{ gap: 12 }}>
              <h2 className="st-title-lg">Upgrade Authority (BLP-015)</h2>
              <div className="st-grid-3" style={{ gap: 12 }}>
                <label className="cs-field">
                  <span className="cs-label">Authority Roles (comma-separated)</span>
                  <input
                    className="cs-input font-mono"
                    value={(state.authorityRoles || []).join(', ')}
                    onChange={(e) =>
                      setState((s) => ({
                        ...s,
                        authorityRoles: e.target.value.split(',').map(toSnake).filter(Boolean),
                      }))
                    }
                    placeholder="e.g. council_admin, steward"
                  />
                </label>
                <label className="cs-field">
                  <span className="cs-label">Threshold (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    className="cs-input tabular-nums"
                    value={state.authorityThresholdPercent || ''}
                    onChange={(e) =>
                      setState((s) => ({
                        ...s,
                        authorityThresholdPercent: Math.max(0, Math.min(100, Math.floor(Number(e.target.value) || 0))),
                      }))
                    }
                    placeholder="e.g. 67"
                  />
                </label>
                <label className="cs-field">
                  <span className="cs-label">Minimum Voters</span>
                  <input
                    type="number"
                    min={0}
                    className="cs-input tabular-nums"
                    value={state.authorityMinVoters || ''}
                    onChange={(e) =>
                      setState((s) => ({
                        ...s,
                        authorityMinVoters: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                      }))
                    }
                    placeholder="e.g. 3"
                  />
                </label>
              </div>
            </div>

            <div className="st-card" style={{ gap: 12 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={Boolean(state.multiOrgEnabled)}
                  onChange={(e) => setState((s) => ({ ...s, multiOrgEnabled: e.target.checked }))}
                />
                Multi-Organisation / Government Governance (requires at least 2 organisations)
              </label>
              {state.multiOrgEnabled ? (
                <>
                  <label className="cs-field" style={{ maxWidth: 240 }}>
                    <span className="cs-label">Required Organisations</span>
                    <input
                      type="number"
                      min={2}
                      className="cs-input tabular-nums"
                      value={state.requiredOrganisations ?? 2}
                      onChange={(e) =>
                        setState((s) => ({ ...s, requiredOrganisations: Math.max(2, Math.floor(Number(e.target.value) || 2)) }))
                      }
                    />
                  </label>
                  <form onSubmit={addOrg} className="cs-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                    <input className="cs-input font-mono" style={{ width: 170 }} placeholder="Organisation ID" value={orgId} onChange={(e) => setOrgId(e.target.value)} />
                    <input className="cs-input font-mono" style={{ flex: 1, minWidth: 160 }} placeholder="Roles (comma-separated)" value={orgRoles} onChange={(e) => setOrgRoles(e.target.value)} />
                    <input type="number" min={1} className="cs-input" style={{ width: 130 }} placeholder="Min approvals" value={orgMinApprovals} onChange={(e) => setOrgMinApprovals(e.target.value)} />
                    <button type="submit" className="st-btn-outline">Add Organisation</button>
                  </form>
                  {(state.organisations || []).length > 0 ? (
                    <div className="cs-table-wrap">
                      <table className="cs-table">
                        <thead><tr><th>Organisation</th><th>Roles</th><th>Min Approvals</th><th /></tr></thead>
                        <tbody>
                          {(state.organisations || []).map((o) => (
                            <tr key={o.id}>
                              <td className="font-mono" style={{ fontWeight: 600 }}>{o.id}</td>
                              <td className="font-mono">{o.roles.join(', ')}</td>
                              <td className="tabular-nums">{o.minimumApprovals}</td>
                              <td style={{ textAlign: 'right' }}>
                                <button type="button" className="cs-btn cs-btn-sm" onClick={() => setState((s) => ({ ...s, organisations: (s.organisations || []).filter((x) => x.id !== o.id) }))}>Remove</button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                </>
              ) : null}
            </div>

            <div className="st-card" style={{ gap: 12 }}>
              <h2 className="st-title-lg">Quorum Rules by Class</h2>
              <form onSubmit={addQuorumRule} className="cs-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                <select className="cs-select" style={{ width: 150 }} value={qClass} onChange={(e) => setQClass(e.target.value as QuorumRuleModel['class'])}>
                  <option value="Routine">Routine</option>
                  <option value="Financial">Financial</option>
                  <option value="Structural">Structural</option>
                  <option value="Constitutional">Constitutional</option>
                </select>
                <input type="number" min={1} max={100} className="cs-input" style={{ width: 130 }} placeholder="Threshold %" value={qThreshold} onChange={(e) => setQThreshold(e.target.value)} />
                <input type="number" min={0} className="cs-input" style={{ width: 130 }} placeholder="Min voters" value={qMinVoters} onChange={(e) => setQMinVoters(e.target.value)} />
                <input type="number" min={0} className="cs-input" style={{ width: 130 }} placeholder="Delay (ms)" value={qDelayMs} onChange={(e) => setQDelayMs(e.target.value)} />
                <button type="submit" className="st-btn-outline">Set Rule</button>
              </form>
              {(state.quorumRules || []).length > 0 ? (
                <div className="cs-table-wrap">
                  <table className="cs-table">
                    <thead><tr><th>Class</th><th>Threshold</th><th>Min Voters</th><th>Delay (ms)</th><th /></tr></thead>
                    <tbody>
                      {(state.quorumRules || []).map((r) => (
                        <tr key={r.class}>
                          <td style={{ fontWeight: 600 }}>{r.class}</td>
                          <td className="font-mono tabular-nums">{r.thresholdPercent}%</td>
                          <td className="tabular-nums">{r.minimumVoters}</td>
                          <td className="tabular-nums">{r.delayMillis}</td>
                          <td style={{ textAlign: 'right' }}>
                            <button type="button" className="cs-btn cs-btn-sm" onClick={() => setState((s) => ({ ...s, quorumRules: (s.quorumRules || []).filter((x) => x.class !== r.class) }))}>Remove</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>

            <div className="st-card" style={{ gap: 12 }}>
              <h2 className="st-title-lg">Change Process Stages</h2>
              <form onSubmit={addStage} className="cs-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                <input className="cs-input font-mono" style={{ width: 150 }} placeholder="Stage ID" value={stageId} onChange={(e) => setStageId(e.target.value)} />
                <input className="cs-input font-mono" style={{ width: 170 }} placeholder="Roles (comma-sep)" value={stageRoles} onChange={(e) => setStageRoles(e.target.value)} />
                <input type="number" min={0} className="cs-input" style={{ width: 130 }} placeholder="Duration (ms)" value={stageDurationMs} onChange={(e) => setStageDurationMs(e.target.value)} />
                <input className="cs-input" style={{ flex: 1, minWidth: 160 }} placeholder="Stage summary" value={stageSummary} onChange={(e) => setStageSummary(e.target.value)} />
                <button type="submit" className="st-btn-outline">Add Stage</button>
              </form>
              {(state.processStages || []).length > 0 ? (
                <div className="cs-table-wrap">
                  <table className="cs-table">
                    <thead><tr><th>Stage</th><th>Roles</th><th>Duration (ms)</th><th>Summary</th><th /></tr></thead>
                    <tbody>
                      {(state.processStages || []).map((st) => (
                        <tr key={st.id}>
                          <td className="font-mono" style={{ fontWeight: 600 }}>{st.id}</td>
                          <td className="font-mono">{st.roles.join(', ') || '-'}</td>
                          <td className="tabular-nums">{st.durationMillis}</td>
                          <td>{st.summary}</td>
                          <td style={{ textAlign: 'right' }}>
                            <button type="button" className="cs-btn cs-btn-sm" onClick={() => setState((s) => ({ ...s, processStages: (s.processStages || []).filter((x) => x.id !== st.id) }))}>Remove</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          </section>
        ) : null}
      </div>

      <footer className="st-l1-dock">
        {onPrev ? <button type="button" className="st-btn-outline" onClick={onPrev}>Back</button> : <span />}
        <div className="cs-row">
          <button type="button" className="st-btn-outline" onClick={() => onSave(state)}>Save draft</button>
          {onNext ? (
            <button
              type="button"
              className="st-btn-primary"
              onClick={() => {
                onSave(state);
                onNext();
              }}
            >
              Next: Integrations
            </button>
          ) : null}
        </div>
      </footer>
    </div>
  );
}
