'use client';

import React, { useState } from 'react';
import { EmptyState, Modal } from './SharedStates';

export interface CollectionField {
  name: string;
  kind: 'text' | 'number' | 'boolean' | 'date' | 'hash' | 'account';
  required: boolean;
}

export interface CollectionModel {
  name: string;
  recordType?: string;
  primaryKey?: string;
  purpose?: string;
  privacyClass: 'open' | 'encrypted' | 'commitment_only';
  storageClass: 'primary' | 'archive' | 'ephemeral';
  fields: CollectionField[];
}

export function Step3ADataModelScreen({
  collections = [],
  onChange,
  onSwitchSubtab,
  onNext,
  onPrev,
}: {
  collections?: CollectionModel[];
  onChange: (next: CollectionModel[]) => void;
  onSwitchSubtab?: (tab: 'step3a' | 'step3b' | 'step3c') => void;
  onNext?: () => void;
  onPrev?: () => void;
}) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [showModal, setShowModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPrivacy, setNewPrivacy] = useState<CollectionModel['privacyClass']>('commitment_only');
  const [fieldName, setFieldName] = useState('');
  const [fieldKind, setFieldKind] = useState<CollectionField['kind']>('text');
  const [fieldRequired, setFieldRequired] = useState(true);

  const active = collections[activeIdx] || null;

  const createEntity = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newName.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
    if (!cleaned || collections.some((c) => c.name === cleaned)) return;
    const next = [...collections, { name: cleaned, privacyClass: newPrivacy, storageClass: 'primary' as const, fields: [] }];
    onChange(next);
    setActiveIdx(next.length - 1);
    setNewName('');
    setShowModal(false);
  };

  const setPrivacy = (privacyClass: CollectionModel['privacyClass']) => {
    if (!active) return;
    onChange(collections.map((c, i) => (i === activeIdx ? { ...c, privacyClass } : c)));
  };

  const addField = (e: React.FormEvent) => {
    e.preventDefault();
    if (!active) return;
    const cleaned = fieldName.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
    if (!cleaned || active.fields.some((f) => f.name === cleaned)) return;
    onChange(
      collections.map((c, i) =>
        i === activeIdx ? { ...c, fields: [...c.fields, { name: cleaned, kind: fieldKind, required: fieldRequired }] } : c,
      ),
    );
    setFieldName('');
  };

  return (
    <div className="st-studio-main">
      <section className="st-studio-bar" style={{ paddingBottom: 0 }}>
        <div className="st-studio-bar-row">
          <h1 className="st-h2">Step 3: Data Schema</h1>
          <button type="button" className="st-btn-primary" onClick={() => setShowModal(true)}>
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>add</span>
            <span>New Custom Entity</span>
          </button>
        </div>
        <nav aria-label="Data schema tabs" className="st-step3-tabs">
          <button type="button" className="st-step3-tab active">Data Model</button>
          <button type="button" className="st-step3-tab" onClick={() => onSwitchSubtab?.('step3b')}>Access & Roles</button>
          <button type="button" className="st-step3-tab" onClick={() => onSwitchSubtab?.('step3c')}>Logic</button>
          <button type="button" className="st-step3-tab" onClick={() => onSwitchSubtab?.('step3b')}>API Schema</button>
          <button type="button" className="st-step3-tab" onClick={() => onSwitchSubtab?.('step3c')}>Workflows</button>
        </nav>
      </section>

      <div className="st-schema-split">
        <aside className="st-pane-side">
          <span className="cs-help" style={{ fontWeight: 600 }}>Entities ({collections.length})</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {collections.map((c, idx) => (
              <button
                key={c.name}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`st-mode-card${idx === activeIdx ? ' selected' : ''}`}
                style={{ padding: '10px 12px', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
              >
                <span style={{ fontSize: 12, fontWeight: 600 }} className="cs-truncate">{c.name}</span>
                <span className="font-mono" style={{ fontSize: 11, color: 'var(--primary)' }}>{c.fields.length} fields</span>
              </button>
            ))}
          </div>

          <div style={{ marginTop: 'auto', paddingTop: 12, borderTop: '1px solid var(--outline-variant)' }}>
            <span className="cs-help" style={{ fontWeight: 600, display: 'block', marginBottom: 4 }}>13 Supported Field Kinds</span>
            <p className="cs-help">Text, LongText, Integer, Decimal, Boolean, Date, Timestamp, Email, URL, FileHash, OptionList, Reference, JSON.</p>
          </div>
        </aside>

        <div className="st-studio-content">
          {!active ? (
            <EmptyState
              icon="schema"
              title="No entities defined yet"
              description="Click New Custom Entity to define collections, privacy classes, and fields."
              action={<button type="button" className="st-btn-primary" onClick={() => setShowModal(true)}>New Custom Entity</button>}
            />
          ) : (
            <>
              <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h2 className="st-title-lg">Entity Privacy Class: {active.name}</h2>
                <div className="st-grid-2" style={{ gap: 12 }}>
                  <label className="cs-field">
                    <span className="cs-label">Primary Key Field</span>
                    <select
                      className="cs-select font-mono"
                      value={active.primaryKey || ''}
                      onChange={(e) =>
                        onChange(collections.map((c, i) => (i === activeIdx ? { ...c, primaryKey: e.target.value } : c)))
                      }
                    >
                      <option value="">Select primary key</option>
                      {active.fields.map((f) => (
                        <option key={f.name} value={f.name}>{f.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="cs-field">
                    <span className="cs-label">Purpose Tag (Required On-Chain)</span>
                    <input
                      className="cs-input font-mono"
                      value={active.purpose || ''}
                      placeholder={`${active.name}_records`}
                      onChange={(e) =>
                        onChange(collections.map((c, i) => (i === activeIdx ? { ...c, purpose: e.target.value } : c)))
                      }
                    />
                  </label>
                </div>
                <div className="st-grid-4">
                  {[
                    { k: 'open', title: 'Open', desc: 'Publicly readable on-chain' },
                    { k: 'commitment_only', title: 'Hash Only', desc: 'Verifiable proof, zero PII' },
                    { k: 'encrypted', title: 'Encrypted Payload', desc: 'Role-key decryption' },
                  ].map((item) => (
                    <button
                      key={item.k}
                      type="button"
                      className={`st-mode-card${active.privacyClass === item.k ? ' selected' : ''}`}
                      style={{ padding: 14 }}
                      onClick={() => setPrivacy(item.k as CollectionModel['privacyClass'])}
                    >
                      <span style={{ fontSize: 13, fontWeight: 600, color: active.privacyClass === item.k ? 'var(--primary)' : 'var(--on-surface)' }}>
                        {item.title}
                      </span>
                      <span className="cs-help">{item.desc}</span>
                    </button>
                  ))}
                  <div className="st-mode-card" style={{ padding: 14, opacity: 0.7 }}>
                    <span style={{ fontSize: 13, fontWeight: 600 }}>External Payload</span>
                    <span className="cs-help">Off-chain vault pointer</span>
                  </div>
                </div>
              </section>

              <section className="st-card" style={{ padding: 16, gap: 12 }}>
                <form onSubmit={addField} className="cs-row">
                  <input className="cs-input" style={{ flex: 1, minWidth: 160 }} placeholder="Field name" value={fieldName} onChange={(e) => setFieldName(e.target.value)} />
                  <select className="cs-select" style={{ width: 150 }} value={fieldKind} onChange={(e) => setFieldKind(e.target.value as CollectionField['kind'])}>
                    <option value="text">Text</option>
                    <option value="number">Number</option>
                    <option value="boolean">Boolean</option>
                    <option value="date">Date</option>
                    <option value="hash">FileHash</option>
                    <option value="account">Account</option>
                  </select>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                    <input type="checkbox" checked={fieldRequired} onChange={(e) => setFieldRequired(e.target.checked)} />
                    Required
                  </label>
                  <button type="submit" className="st-btn-primary">Add Field</button>
                </form>

                <div className="cs-table-wrap">
                  <table className="cs-table">
                    <thead>
                      <tr>
                        <th>Field Name</th>
                        <th>Kind</th>
                        <th>Constraints</th>
                        <th>Privacy</th>
                      </tr>
                    </thead>
                    <tbody>
                      {active.fields.length === 0 ? (
                        <tr><td colSpan={4} style={{ color: 'var(--on-surface-variant)' }}>No fields added yet.</td></tr>
                      ) : (
                        active.fields.map((f) => (
                          <tr key={f.name}>
                            <td className="font-mono">{f.name}</td>
                            <td>{f.kind}</td>
                            <td>{f.required ? 'Required' : 'Optional'}</td>
                            <td>{active.privacyClass}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </div>
      </div>

      <footer className="st-l1-dock">
        {onPrev ? <button type="button" className="st-btn-outline" onClick={onPrev}>Back</button> : <span />}
        {onNext ? <button type="button" className="st-btn-primary" onClick={onNext}>Next: Access & Roles</button> : null}
      </footer>

      {showModal ? (
        <Modal title="New Custom Entity" onClose={() => setShowModal(false)}>
          <form onSubmit={createEntity} className="cs-stack-sm">
            <label className="cs-field">
              <span className="cs-label">Entity Name</span>
              <input className="cs-input" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. FeeReceipt" required />
            </label>
            <label className="cs-field">
              <span className="cs-label">Privacy Class</span>
              <select className="cs-select" value={newPrivacy} onChange={(e) => setNewPrivacy(e.target.value as CollectionModel['privacyClass'])}>
                <option value="commitment_only">Hash Only</option>
                <option value="open">Open</option>
                <option value="encrypted">Encrypted Payload</option>
              </select>
            </label>
            <div className="cs-row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
              <button type="button" className="st-btn-outline" onClick={() => setShowModal(false)}>Cancel</button>
              <button type="submit" className="st-btn-primary">Create Entity</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
