'use client';

import React, { useState } from 'react';
import { EmptyState, Modal, StatusBadge } from './SharedStates';

export interface LogicRule {
  id: string;
  name: string;
  when: string;
  then: string;
  why: string;
  transactionClass: 'Routine' | 'Financial' | 'Structural' | 'Constitutional';
}

export function Step3CLogicWorkflowsScreen({
  rules = [],
  onChange,
  onSwitchSubtab,
  onNext,
  onPrev,
}: {
  rules?: LogicRule[];
  onChange: (next: LogicRule[]) => void;
  onSwitchSubtab?: (tab: 'step3a' | 'step3b' | 'step3c') => void;
  onNext?: () => void;
  onPrev?: () => void;
}) {
  const [showModal, setShowModal] = useState(false);
  const [name, setName] = useState('');
  const [when, setWhen] = useState('');
  const [then, setThen] = useState('');
  const [why, setWhy] = useState('');
  const [txClass, setTxClass] = useState<LogicRule['transactionClass']>('Routine');

  const saveRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!when.trim() || !then.trim()) return;
    onChange([
      ...rules,
      {
        id: `rule_${Date.now()}`,
        name: name.trim() || when.trim(),
        when: when.trim(),
        then: then.trim(),
        why: why.trim(),
        transactionClass: txClass,
      },
    ]);
    setName('');
    setWhen('');
    setThen('');
    setWhy('');
    setShowModal(false);
  };

  const latest = rules[rules.length - 1] || null;

  return (
    <div className="st-studio-main">
      <section className="st-studio-bar" style={{ paddingBottom: 0 }}>
        <div className="st-studio-bar-row">
          <div>
            <h1 className="st-h2">Step 3: Logic & Workflows</h1>
            <span className="cs-help">52 visual logic blocks - Cycle check active - State-machine deadline guards</span>
          </div>
          <button type="button" className="st-btn-primary" onClick={() => setShowModal(true)}>
            + New When-Then-Why Rule
          </button>
        </div>
        <nav aria-label="Data schema tabs" className="st-step3-tabs">
          <button type="button" className="st-step3-tab" onClick={() => onSwitchSubtab?.('step3a')}>Data Model</button>
          <button type="button" className="st-step3-tab" onClick={() => onSwitchSubtab?.('step3b')}>Access & Roles</button>
          <button type="button" className="st-step3-tab active">Logic</button>
          <button type="button" className="st-step3-tab" onClick={() => onSwitchSubtab?.('step3b')}>API Schema</button>
          <button type="button" className="st-step3-tab active">Workflows</button>
        </nav>
      </section>

      <div className="st-studio-content">
        <section className="st-card" style={{ gap: 14 }}>
          <div className="cs-between">
            <h2 className="st-title-lg">Visual Logic Canvas & Formula Bar</h2>
            <span className="st-status-pill" style={{ background: '#145D00', color: '#FFFFFF' }}>
              0 Cycles Detected
            </span>
          </div>

          <div className="st-card-inner font-mono" style={{ fontSize: 12 }}>
            {latest
              ? `fx: IF ${latest.when} THEN ${latest.then}`
              : 'fx: Add a rule to display its compiled formula expression'}
          </div>

          <div className="st-grid-3" style={{ gap: 12 }}>
            <div className="st-card-inner">
              <span style={{ fontSize: 11, fontWeight: 600, color: '#004AAD' }}>WHEN Trigger</span>
              <p style={{ fontSize: 12 }}>{latest?.when || '-'}</p>
            </div>
            <div className="st-card-inner">
              <span style={{ fontSize: 11, fontWeight: 600, color: '#735C00' }}>GUARD Class</span>
              <p style={{ fontSize: 12 }}>{latest?.transactionClass || '-'}</p>
            </div>
            <div className="st-card-inner">
              <span style={{ fontSize: 11, fontWeight: 600, color: '#0C4300' }}>THEN Action</span>
              <p style={{ fontSize: 12 }}>{latest?.then || '-'}</p>
            </div>
          </div>
        </section>

        <section className="st-card" style={{ gap: 14 }}>
          <div className="cs-between">
            <h2 className="st-title-lg">Rules ({rules.length})</h2>
          </div>
          {rules.length === 0 ? (
            <EmptyState
              icon="account_tree"
              title="No logic rules defined yet"
              description="Click + New When-Then-Why Rule to add a deterministic transition."
              action={<button type="button" className="st-btn-primary" onClick={() => setShowModal(true)}>Add Rule</button>}
            />
          ) : (
            <div className="cs-table-wrap">
              <table className="cs-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Class</th>
                    <th>When</th>
                    <th>Then</th>
                    <th>Why</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rules.map((r) => (
                    <tr key={r.id}>
                      <td style={{ fontWeight: 600 }}>{r.name}</td>
                      <td><StatusBadge label={r.transactionClass} tone="primary" /></td>
                      <td className="font-mono">{r.when}</td>
                      <td className="font-mono">{r.then}</td>
                      <td>{r.why || '-'}</td>
                      <td style={{ textAlign: 'right' }}>
                        <button type="button" className="cs-btn cs-btn-sm" onClick={() => onChange(rules.filter((x) => x.id !== r.id))}>
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <footer className="st-l1-dock">
        {onPrev ? <button type="button" className="st-btn-outline" onClick={onPrev}>Back</button> : <span />}
        {onNext ? <button type="button" className="st-btn-primary" onClick={onNext}>Next: Economics</button> : null}
      </footer>

      {showModal ? (
        <Modal title="When, Then, Why Rule" onClose={() => setShowModal(false)}>
          <form onSubmit={saveRule} className="cs-stack-sm">
            <label className="cs-field">
              <span className="cs-label">Rule Name</span>
              <input className="cs-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Approve permit" />
            </label>
            <label className="cs-field">
              <span className="cs-label">Transaction Class</span>
              <select className="cs-select" value={txClass} onChange={(e) => setTxClass(e.target.value as LogicRule['transactionClass'])}>
                <option value="Routine">Routine (51% threshold)</option>
                <option value="Financial">Financial (67% threshold)</option>
                <option value="Structural">Structural (80% threshold)</option>
                <option value="Constitutional">Constitutional (90% threshold)</option>
              </select>
            </label>
            <label className="cs-field">
              <span className="cs-label">When (Trigger)</span>
              <input className="cs-input font-mono" value={when} onChange={(e) => setWhen(e.target.value)} placeholder="InspectionLog.created" required />
            </label>
            <label className="cs-field">
              <span className="cs-label">Then (Action)</span>
              <input className="cs-input font-mono" value={then} onChange={(e) => setThen(e.target.value)} placeholder="Transition status to Approved" required />
            </label>
            <label className="cs-field">
              <span className="cs-label">Why (Plain-language audit reason)</span>
              <input className="cs-input" value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Audit rationale" />
            </label>
            <div className="cs-row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
              <button type="button" className="st-btn-outline" onClick={() => setShowModal(false)}>Cancel</button>
              <button type="submit" className="st-btn-primary">Save Rule</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
