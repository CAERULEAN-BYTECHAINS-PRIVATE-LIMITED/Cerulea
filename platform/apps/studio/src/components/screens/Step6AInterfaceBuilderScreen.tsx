'use client';

import React, { useMemo, useState } from 'react';
import { EmptyState, StatusBadge } from './SharedStates';
import type { CollectionModel } from './Step3ADataModelScreen';
import type { ActionModel } from './Step3CLogicWorkflowsScreen';

type ScreenKind = 'list' | 'create' | 'detail' | 'approval';

const COMPONENT_PALETTE = [
  { id: 'table', label: 'Data Table', icon: 'table_chart' },
  { id: 'metric', label: 'Metric Card', icon: 'analytics' },
  { id: 'form', label: 'Action Form', icon: 'edit_note' },
  { id: 'approval', label: 'Approval Bar', icon: 'verified' },
  { id: 'audit', label: 'Audit Trail', icon: 'history' },
  { id: 'file_hash', label: 'File Hash', icon: 'fingerprint' },
] as const;

export function Step6AInterfaceBuilderScreen({
  projectName,
  collections = [],
  actions = [],
  roles = [],
  onNext,
  onPrev,
}: {
  projectName?: string;
  collections?: CollectionModel[];
  actions?: ActionModel[];
  roles?: string[];
  onNext?: () => void;
  onPrev?: () => void;
}) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [screenKind, setScreenKind] = useState<ScreenKind>('list');
  const [previewRole, setPreviewRole] = useState('all');
  const [breakpoint, setBreakpoint] = useState<'desktop' | 'mobile'>('desktop');
  const [conflictRule, setConflictRule] = useState('KeepStored');
  const [enabledComponents, setEnabledComponents] = useState<Record<string, boolean>>({
    table: true,
    metric: true,
    form: true,
    approval: true,
    audit: true,
    file_hash: false,
  });

  const active = collections[selectedIdx] || null;

  const relatedActions = useMemo(() => {
    if (!active) return [];
    const target = active.name.toLowerCase();
    return actions.filter((a) => {
      const matchEffect = (a.effectsJson || '').toLowerCase().includes(target);
      const matchName = a.name.toLowerCase().includes(target);
      return matchEffect || matchName;
    });
  }, [active, actions]);

  const roleFilteredActions = useMemo(() => {
    if (previewRole === 'all') return relatedActions;
    return relatedActions.filter(
      (a) => a.permittedRoles.length === 0 || a.permittedRoles.includes(previewRole),
    );
  }, [relatedActions, previewRole]);

  const isEncryptedCollection =
    active !== null &&
    (active.privacyClass === 'encrypted' || active.privacyClass === 'commitment_only');

  const visibleFields = useMemo(() => {
    if (!active) return [];
    if (previewRole === 'public_reader' && isEncryptedCollection) {
      return [];
    }
    return active.fields;
  }, [active, previewRole, isEncryptedCollection]);

  const toggleComponent = (id: string) => {
    setEnabledComponents((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="st-studio-main">
      <section className="st-studio-bar" style={{ padding: '12px 24px' }}>
        <div className="st-studio-bar-row">
          <div className="cs-row" style={{ gap: 10 }}>
            <h1 className="st-title-lg">Step 6A: Interface Builder</h1>
            <span className="st-status-pill" style={{ background: '#145D00', color: '#FFFFFF' }}>
              WCAG 2.2 AA
            </span>
            <span className="cs-help">Live side-by-side preview of your generated app screens</span>
          </div>

          <div className="cs-row">
            <select
              aria-label="Preview role"
              className="cs-select"
              style={{ width: 'auto', padding: '5px 10px', fontSize: 12 }}
              value={previewRole}
              onChange={(e) => setPreviewRole(e.target.value)}
            >
              <option value="all">Role: All</option>
              {roles.map((r) => (
                <option key={r} value={r}>Role: {r}</option>
              ))}
              <option value="public_reader">Role: Public Reader</option>
            </select>
            <select
              aria-label="Breakpoint"
              className="cs-select"
              style={{ width: 'auto', padding: '5px 10px', fontSize: 12 }}
              value={breakpoint}
              onChange={(e) => setBreakpoint(e.target.value as 'desktop' | 'mobile')}
            >
              <option value="desktop">Desktop (1280px)</option>
              <option value="mobile">Mobile (390px)</option>
            </select>
            {onNext ? (
              <button type="button" className="st-btn-primary" style={{ padding: '6px 14px' }} onClick={onNext}>
                Next: Verify & Deploy
              </button>
            ) : null}
          </div>
        </div>
      </section>

      <div className="st-3pane">
        {/* Left Pane: Screens & Components */}
        <aside className="st-pane-side" style={{ gap: 14 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="cs-help" style={{ fontWeight: 600 }}>Auto-Generated Screens ({collections.length})</span>
            {collections.length === 0 ? (
              <p className="cs-help">Add collections in Step 3A to generate live app screens.</p>
            ) : (
              collections.map((c, idx) => (
                <button
                  key={c.name}
                  type="button"
                  className={`st-studio-step-item${idx === selectedIdx ? ' active' : ''}`}
                  onClick={() => setSelectedIdx(idx)}
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 15 }}>table_rows</span>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>{c.name}</span>
                </button>
              ))
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 12, borderTop: '1px solid var(--outline-variant)' }}>
            <span className="cs-help" style={{ fontWeight: 600 }}>Screen Mode</span>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              {([
                { id: 'list', label: 'List View' },
                { id: 'create', label: 'Create Form' },
                { id: 'detail', label: 'Detail View' },
                { id: 'approval', label: 'Approvals' },
              ] as const).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  className={`cs-btn cs-btn-sm${screenKind === mode.id ? ' st-btn-primary' : ''}`}
                  style={{ fontSize: 11, justifyContent: 'center' }}
                  onClick={() => setScreenKind(mode.id)}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ marginTop: 'auto', paddingTop: 12, borderTop: '1px solid var(--outline-variant)' }}>
            <span className="cs-help" style={{ fontWeight: 600, display: 'block', marginBottom: 8 }}>Component Palette</span>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              {COMPONENT_PALETTE.map((comp) => {
                const on = Boolean(enabledComponents[comp.id]);
                return (
                  <button
                    key={comp.id}
                    type="button"
                    onClick={() => toggleComponent(comp.id)}
                    className="st-card-inner"
                    style={{
                      alignItems: 'center',
                      padding: '8px 6px',
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                      border: on ? '1px solid var(--primary)' : '1px solid var(--outline-variant)',
                      background: on ? 'var(--primary-fixed)' : 'var(--surface-low)',
                      color: on ? 'var(--on-primary-fixed)' : 'var(--on-surface-variant)',
                    }}
                  >
                    {comp.label}
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Center Pane: Live Side-by-Side App Frame */}
        <section style={{ padding: 20, background: 'var(--surface)', display: 'flex', justifyContent: 'center', overflow: 'auto' }}>
          {!active ? (
            <EmptyState
              icon="web"
              title="No generated screens yet"
              description="Add collections in Step 3A to preview your live application screens."
            />
          ) : (
            <div
              style={{
                width: '100%',
                maxWidth: breakpoint === 'mobile' ? 390 : 960,
                borderRadius: 14,
                border: '1px solid var(--outline-variant)',
                background: 'var(--surface-lowest, #FFFFFF)',
                boxShadow: '0 8px 28px rgba(0,0,0,0.06)',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                alignSelf: 'flex-start',
              }}
            >
              {/* Simulated App Top Bar */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 16px',
                  borderBottom: '1px solid var(--outline-variant)',
                  background: 'var(--surface-low)',
                }}
              >
                <div className="cs-row" style={{ gap: 8 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 9999, background: '#ef4444' }} />
                  <span style={{ width: 8, height: 8, borderRadius: 9999, background: '#f59e0b' }} />
                  <span style={{ width: 8, height: 8, borderRadius: 9999, background: '#22c55e' }} />
                  <span className="font-mono cs-help" style={{ marginLeft: 8 }}>
                    {projectName || 'App'} / {active.name} / {screenKind}
                  </span>
                </div>
                <StatusBadge label={`Role: ${previewRole}`} tone="primary" />
              </div>

              {/* Simulated App Body (Sidebar + Main View) */}
              <div style={{ display: 'flex', minHeight: 420, flexDirection: breakpoint === 'mobile' ? 'column' : 'row' }}>
                {breakpoint === 'desktop' ? (
                  <nav
                    aria-label="Preview app navigation"
                    style={{
                      width: 170,
                      flexShrink: 0,
                      borderRight: '1px solid var(--outline-variant)',
                      padding: 12,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                      background: 'var(--surface-low)',
                    }}
                  >
                    <span style={{ fontSize: 11, fontWeight: 700, padding: '4px 8px', color: 'var(--on-surface-variant)', textTransform: 'uppercase' }}>
                      {projectName || 'Application'}
                    </span>
                    {collections.map((c, idx) => (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => setSelectedIdx(idx)}
                        style={{
                          textAlign: 'left',
                          padding: '6px 10px',
                          borderRadius: 6,
                          border: 'none',
                          cursor: 'pointer',
                          fontSize: 12,
                          fontWeight: idx === selectedIdx ? 700 : 500,
                          background: idx === selectedIdx ? 'var(--primary-fixed)' : 'transparent',
                          color: idx === selectedIdx ? 'var(--on-primary-fixed)' : 'var(--on-surface)',
                        }}
                      >
                        {c.name}
                      </button>
                    ))}
                  </nav>
                ) : null}

                <div style={{ flex: 1, padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div className="cs-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                    <div>
                      <h2 className="st-title-lg" style={{ fontSize: 18, textTransform: 'capitalize' }}>
                        {active.name}
                      </h2>
                      <span className="cs-help">
                        Privacy: {active.privacyClass} · {visibleFields.length} visible field{visibleFields.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="st-btn-primary"
                      style={{ padding: '6px 12px', fontSize: 12 }}
                      onClick={() => setScreenKind(screenKind === 'create' ? 'list' : 'create')}
                    >
                      {screenKind === 'create' ? 'Back to List' : `+ New ${active.name}`}
                    </button>
                  </div>

                  {/* Metric Row */}
                  {enabledComponents.metric ? (
                    <div style={{ display: 'grid', gridTemplateColumns: breakpoint === 'mobile' ? '1fr 1fr' : 'repeat(3, 1fr)', gap: 10 }}>
                      <div className="st-card-inner" style={{ padding: 12 }}>
                        <span className="cs-help" style={{ fontSize: 11 }}>Schema Fields</span>
                        <span className="st-title-lg tabular-nums">{visibleFields.length}</span>
                      </div>
                      <div className="st-card-inner" style={{ padding: 12 }}>
                        <span className="cs-help" style={{ fontSize: 11 }}>Bound Actions</span>
                        <span className="st-title-lg tabular-nums">{roleFilteredActions.length}</span>
                      </div>
                      <div className="st-card-inner" style={{ padding: 12 }}>
                        <span className="cs-help" style={{ fontSize: 11 }}>Conflict Rule</span>
                        <span className="font-mono" style={{ fontSize: 12, fontWeight: 600 }}>{conflictRule}</span>
                      </div>
                    </div>
                  ) : null}

                  {/* Active Screen Body */}
                  {screenKind === 'list' && enabledComponents.table ? (
                    <div className="cs-table-wrap">
                      <table className="cs-table">
                        <thead>
                          <tr>
                            {visibleFields.length > 0 ? (
                              visibleFields.map((f) => (
                                <th key={f.name} className="font-mono" style={{ fontSize: 11 }}>
                                  {f.name}
                                  {isEncryptedCollection ? ' (enc)' : ''}
                                </th>
                              ))
                            ) : (
                              <th>No fields declared</th>
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td colSpan={Math.max(visibleFields.length, 1)} style={{ textAlign: 'center', padding: 24 }}>
                              <span className="cs-help">
                                Live rows populate here after deployment via the Cerulea APIs collection endpoint.
                              </span>
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  ) : null}

                  {screenKind === 'create' && enabledComponents.form ? (
                    <div className="st-card-inner" style={{ gap: 12, padding: 16 }}>
                      <span style={{ fontWeight: 700, fontSize: 13 }}>Create {active.name} Record</span>
                      <div style={{ display: 'grid', gridTemplateColumns: breakpoint === 'mobile' ? '1fr' : '1fr 1fr', gap: 12 }}>
                        {visibleFields.map((f) => (
                          <label key={f.name} className="cs-field">
                            <span className="cs-label">
                              {f.name} {f.required ? '*' : ''}
                              <span className="cs-help font-mono" style={{ marginLeft: 6, fontSize: 10 }}>({f.kind})</span>
                            </span>
                            {f.kind === 'boolean' ? (
                              <select className="cs-select" disabled>
                                <option>true / false</option>
                              </select>
                            ) : (
                              <input
                                className="cs-input font-mono"
                                disabled
                                placeholder={isEncryptedCollection ? 'Client-sealed encrypted value' : `Enter ${f.kind}`}
                              />
                            )}
                          </label>
                        ))}
                      </div>
                      {enabledComponents.file_hash ? (
                        <div className="cs-field">
                          <span className="cs-label">File Hash Commitment</span>
                          <input className="cs-input font-mono" disabled placeholder="0x... (SHA-256 / BLAKE2b)" />
                        </div>
                      ) : null}
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                        <button type="button" className="cs-btn cs-btn-sm" onClick={() => setScreenKind('list')}>Cancel</button>
                        <button type="button" className="st-btn-primary" style={{ padding: '6px 14px', fontSize: 12 }} disabled>
                          Submit Transaction
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {screenKind === 'detail' ? (
                    <div className="st-card-inner" style={{ gap: 10, padding: 16 }}>
                      <span style={{ fontWeight: 700, fontSize: 13 }}>{active.name} Detail Layout</span>
                      <div className="cs-kv-list">
                        {visibleFields.map((f) => (
                          <div key={f.name} className="cs-kv-row">
                            <span className="cs-kv-key font-mono">{f.name}</span>
                            <span className="cs-kv-val font-mono">{isEncryptedCollection ? 'Encrypted (role key required)' : `<${f.kind}>`}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {(screenKind === 'approval' || enabledComponents.approval) && roleFilteredActions.length > 0 ? (
                    <div className="st-card-inner" style={{ gap: 8, padding: 14 }}>
                      <span style={{ fontWeight: 700, fontSize: 12 }}>Approval & Action Bar</span>
                      <div className="cs-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                        {roleFilteredActions.map((act) => (
                          <span key={act.id} className="st-status-pill" style={{ background: 'var(--primary-fixed)', color: 'var(--on-primary-fixed)' }}>
                            {act.name} ({act.transactionClass})
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {enabledComponents.audit ? (
                    <div className="st-card-inner" style={{ gap: 4, padding: 12 }}>
                      <span style={{ fontWeight: 600, fontSize: 12 }}>Audit Trail</span>
                      <span className="cs-help" style={{ fontSize: 11 }}>
                        Displays immutable on-chain events emitted for {active.name} once deployed.
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Right Pane: Inspector & Rules */}
        <aside className="st-pane-right" style={{ justifyContent: 'flex-start', gap: 12 }}>
          <h2 className="st-title-lg" style={{ fontSize: 16 }}>Inspector & Rules</h2>
          <label className="cs-field">
            <span className="cs-label">Bound Collection</span>
            <input className="cs-input font-mono" value={active?.name || '-'} readOnly />
          </label>
          <label className="cs-field">
            <span className="cs-label">Active Screen</span>
            <input className="cs-input font-mono" value={screenKind} readOnly />
          </label>
          <label className="cs-field">
            <span className="cs-label">Offline Conflict Rule</span>
            <select className="cs-select" value={conflictRule} onChange={(e) => setConflictRule(e.target.value)}>
              <option value="KeepStored">Keep Stored (Ledger Authority)</option>
              <option value="TakeCaptured">Take Captured</option>
              <option value="LaterTimestamp">Later Timestamp Wins</option>
              <option value="AskAPerson">Ask A Person (Manual Queue)</option>
            </select>
          </label>
          <div className="st-card-inner" style={{ padding: 10, gap: 4 }}>
            <span className="cs-help" style={{ fontWeight: 600 }}>Visible Fields</span>
            <span className="font-mono" style={{ fontSize: 11 }}>
              {visibleFields.length > 0 ? visibleFields.map((f) => f.name).join(', ') : '-'}
            </span>
          </div>
          <div className="st-card-inner" style={{ padding: 10, gap: 4 }}>
            <span className="cs-help" style={{ fontWeight: 600 }}>Bound Actions ({roleFilteredActions.length})</span>
            <span className="font-mono" style={{ fontSize: 11 }}>
              {roleFilteredActions.length > 0 ? roleFilteredActions.map((a) => a.name).join(', ') : 'None for this role'}
            </span>
          </div>
        </aside>
      </div>

      <footer className="st-l1-dock">
        {onPrev ? <button type="button" className="st-btn-outline" onClick={onPrev}>Back</button> : <span />}
        {onNext ? <button type="button" className="st-btn-primary" onClick={onNext}>Next: Verify & Deploy</button> : null}
      </footer>
    </div>
  );
}
