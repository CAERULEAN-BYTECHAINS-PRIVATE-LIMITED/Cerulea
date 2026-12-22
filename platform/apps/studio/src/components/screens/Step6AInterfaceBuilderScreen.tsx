'use client';

import React, { useState } from 'react';
import { EmptyState } from './SharedStates';
import type { CollectionModel } from './Step3ADataModelScreen';

export function Step6AInterfaceBuilderScreen({
  collections = [],
  onNext,
  onPrev,
}: {
  collections?: CollectionModel[];
  onNext?: () => void;
  onPrev?: () => void;
}) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [previewRole, setPreviewRole] = useState('default');
  const [breakpoint, setBreakpoint] = useState<'desktop' | 'mobile'>('desktop');
  const [conflictRule, setConflictRule] = useState('server_wins');

  const active = collections[selectedIdx] || null;

  return (
    <div className="st-studio-main">
      <section className="st-studio-bar" style={{ padding: '12px 24px' }}>
        <div className="st-studio-bar-row">
          <div className="cs-row">
            <h1 className="st-title-lg">Step 6A: Interface Builder</h1>
            <span className="st-status-pill" style={{ background: '#145D00', color: '#FFFFFF' }}>
              WCAG 2.2 AA
            </span>
          </div>

          <div className="cs-row">
            <select aria-label="Preview role" className="cs-select" style={{ width: 'auto', padding: '5px 10px', fontSize: 12 }} value={previewRole} onChange={(e) => setPreviewRole(e.target.value)}>
              <option value="default">Role: Default</option>
              <option value="admin">Role: Administrator</option>
              <option value="reader">Role: Public Reader</option>
            </select>
            <select aria-label="Breakpoint" className="cs-select" style={{ width: 'auto', padding: '5px 10px', fontSize: 12 }} value={breakpoint} onChange={(e) => setBreakpoint(e.target.value as 'desktop' | 'mobile')}>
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
        <aside className="st-pane-side">
          <span className="cs-help" style={{ fontWeight: 600 }}>Auto-Generated Screens ({collections.length})</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {collections.length === 0 ? (
              <p className="cs-help">Add entities in Step 3A to generate screens.</p>
            ) : (
              collections.map((c, idx) => (
                <button
                  key={c.name}
                  type="button"
                  className={`st-studio-step-item${idx === selectedIdx ? ' active' : ''}`}
                  onClick={() => setSelectedIdx(idx)}
                >
                  <span style={{ fontSize: 12, fontWeight: 600 }}>{idx + 1}. {c.name}</span>
                </button>
              ))
            )}
          </div>

          <div style={{ marginTop: 'auto', paddingTop: 12, borderTop: '1px solid var(--outline-variant)' }}>
            <span className="cs-help" style={{ fontWeight: 600, display: 'block', marginBottom: 8 }}>Component Palette</span>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 11, fontWeight: 600 }}>
              <span className="st-card-inner" style={{ alignItems: 'center', padding: 6 }}>Data Table</span>
              <span className="st-card-inner" style={{ alignItems: 'center', padding: 6 }}>Metric Card</span>
              <span className="st-card-inner" style={{ alignItems: 'center', padding: 6 }}>Approval Bar</span>
              <span className="st-card-inner" style={{ alignItems: 'center', padding: 6 }}>File Hash</span>
            </div>
          </div>
        </aside>

        <section style={{ padding: 24, background: 'var(--surface)', display: 'flex', justifyContent: 'center' }}>
          {!active ? (
            <EmptyState icon="web" title="No generated screens yet" description="Add collections in Step 3A to preview their list and detail layouts." />
          ) : (
            <div
              className="st-card"
              style={{
                width: '100%',
                maxWidth: breakpoint === 'mobile' ? 390 : 900,
                alignSelf: 'flex-start',
                gap: 16,
              }}
            >
              <div className="cs-between">
                <h2 className="st-title-lg" style={{ fontSize: 16 }}>{active.name} - List View</h2>
                <span className="font-mono" style={{ fontSize: 11, color: 'var(--primary)' }}>12-col Grid</span>
              </div>
              <div style={{ padding: 16, borderRadius: 8, border: '1px dashed var(--primary)', background: 'var(--surface-low)' }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)' }}>
                  Bound Table: {active.name} ({active.privacyClass})
                </div>
                <div style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 4 }}>
                  Columns: {active.fields.length ? active.fields.map((f) => f.name).join(', ') : 'None defined yet'}
                </div>
              </div>
            </div>
          )}
        </section>

        <aside className="st-pane-right" style={{ justifyContent: 'flex-start' }}>
          <h2 className="st-title-lg" style={{ fontSize: 16 }}>Inspector & Rules</h2>
          <label className="cs-field">
            <span className="cs-label">Bound Entity</span>
            <input className="cs-input font-mono" value={active?.name || '-'} readOnly />
          </label>
          <label className="cs-field">
            <span className="cs-label">Offline Conflict Rule</span>
            <select className="cs-select" value={conflictRule} onChange={(e) => setConflictRule(e.target.value)}>
              <option value="server_wins">Server Wins (Ledger Authority)</option>
              <option value="timestamp_wins">Latest Timestamp Wins</option>
              <option value="manual_queue">Manual Merge Queue</option>
            </select>
          </label>
        </aside>
      </div>

      <footer className="st-l1-dock">
        {onPrev ? <button type="button" className="st-btn-outline" onClick={onPrev}>Back</button> : <span />}
        {onNext ? <button type="button" className="st-btn-primary" onClick={onNext}>Next: Verify & Deploy</button> : null}
      </footer>
    </div>
  );
}
