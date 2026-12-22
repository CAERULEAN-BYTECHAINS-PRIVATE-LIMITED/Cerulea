'use client';

import React, { useState } from 'react';

export interface EconomicsState {
  feeModel: 'sponsored' | 'flat_usd' | 'metered';
  flatFeeUsd: string;
  trialDays: string;
  governanceProfile: 'routine' | 'balanced' | 'strict';
  auditExportEnabled: boolean;
  dataResidencyEnabled: boolean;
  paymentProvider: string;
  quorumPercent: number;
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
    feeModel: initial?.feeModel || 'flat_usd',
    flatFeeUsd: initial?.flatFeeUsd || '',
    trialDays: initial?.trialDays || '',
    governanceProfile: initial?.governanceProfile || 'balanced',
    auditExportEnabled: initial?.auditExportEnabled ?? true,
    dataResidencyEnabled: initial?.dataResidencyEnabled ?? true,
    paymentProvider: initial?.paymentProvider || 'stripe',
    quorumPercent: initial?.quorumPercent ?? 67,
  });

  return (
    <div className="st-studio-main">
      <section className="st-studio-bar" style={{ paddingBottom: 0 }}>
        <div className="st-studio-bar-row">
          <h1 className="st-h2">Step 4: Economics & Governance</h1>
          <span className="st-status-pill" style={{ background: '#145D00', color: '#FFFFFF' }}>
            Governance Policy Active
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
              <h2 className="st-title-lg">Fiat Fee & Pricing Controls</h2>
              <label className="cs-field">
                <span className="cs-label">Filing Fee (USD)</span>
                <input
                  type="text"
                  className="cs-input font-mono tabular-nums"
                  value={state.flatFeeUsd}
                  onChange={(e) => setState((s) => ({ ...s, flatFeeUsd: e.target.value }))}
                  placeholder="0.00"
                />
              </label>
              <label className="cs-field">
                <span className="cs-label">Trial / Grace Period (days)</span>
                <input
                  type="text"
                  className="cs-input tabular-nums"
                  value={state.trialDays}
                  onChange={(e) => setState((s) => ({ ...s, trialDays: e.target.value }))}
                  placeholder="14"
                />
              </label>
              <label className="cs-field">
                <span className="cs-label">Usage Metering</span>
                <select
                  className="cs-select"
                  value={state.feeModel}
                  onChange={(e) => setState((s) => ({ ...s, feeModel: e.target.value as EconomicsState['feeModel'] }))}
                >
                  <option value="sponsored">Relayer-sponsored</option>
                  <option value="flat_usd">Per Filing (Flat USD)</option>
                  <option value="metered">Monthly Metered Tier</option>
                </select>
              </label>
            </div>

            <div className="st-card" style={{ gap: 14 }}>
              <h2 className="st-title-lg">Settlement Summary</h2>
              <p style={{ fontSize: 13, color: 'var(--on-surface-variant)' }}>
                Fees settle in USD with automated receipt generation and immutable audit exports.
              </p>
              <div className="st-card-inner" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="cs-label">Treasury Settlement</span>
                <span className="font-mono" style={{ fontSize: 12, color: 'var(--success-dark)', fontWeight: 600 }}>ACH / Card - USD</span>
              </div>
            </div>
          </section>
        ) : null}

        {tab === 'payments' ? (
          <section className="st-card" style={{ gap: 14 }}>
            <h2 className="st-title-lg">Payment Provider & Checkout Settings</h2>
            <div className="st-grid-2" style={{ gap: 14 }}>
              <label className="cs-field">
                <span className="cs-label">Primary Processor</span>
                <select
                  className="cs-select"
                  value={state.paymentProvider}
                  onChange={(e) => setState((s) => ({ ...s, paymentProvider: e.target.value }))}
                >
                  <option value="stripe">Stripe</option>
                  <option value="adyen">Adyen</option>
                </select>
              </label>
              <label className="cs-field">
                <span className="cs-label">Checkout Currency</span>
                <input type="text" className="cs-input" value="USD ($)" readOnly />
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

        <section style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="st-card" style={{ gap: 8 }}>
            <div className="cs-between">
              <h2 className="st-title-lg">Governance Profile Summary</h2>
              <span className="st-status-pill" style={{ background: 'var(--primary)', color: 'var(--on-primary)' }}>
                Quorum: {state.quorumPercent}%
              </span>
            </div>
            <p className="cs-help">
              Policy changes enforce per-domain finality thresholds directly in the Commit Engine.
            </p>
          </div>

          <div className="cs-table-wrap">
            <table className="cs-table">
              <thead>
                <tr>
                  <th>Transaction Class</th>
                  <th>Quorum Threshold</th>
                  <th>Scope & Consequence</th>
                </tr>
              </thead>
              <tbody>
                <tr><td style={{ fontWeight: 600 }}>Class 1 - Routine</td><td className="font-mono tabular-nums">51%</td><td>Routine record filings and updates</td></tr>
                <tr><td style={{ fontWeight: 600 }}>Class 2 - Financial</td><td className="font-mono tabular-nums">67%</td><td>Value transfers, revocations, and fee updates</td></tr>
                <tr><td style={{ fontWeight: 600 }}>Class 3 - Structural</td><td className="font-mono tabular-nums">80%</td><td>Role permissions and schema changes</td></tr>
                <tr><td style={{ fontWeight: 600 }}>Class 4 - Constitutional</td><td className="font-mono tabular-nums">90%</td><td>Validator set replacement and chain upgrades</td></tr>
              </tbody>
            </table>
          </div>
        </section>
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
