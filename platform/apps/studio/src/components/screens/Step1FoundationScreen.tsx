'use client';

import React, { useEffect, useState } from 'react';
import { Modal } from './SharedStates';
import { extractArray, fetchJson } from './api';

export interface FoundationState {
  projectName: string;
  projectSlug?: string;
  description: string;
  division: string;
  visibilityMode: 'public' | 'permissioned' | 'hybrid';
  portMode?: 'connect' | 'full_port';
  workspace?: string;
  networkName: string;
  chainId: string;
  targetBlockMs?: number;
  retentionDays?: number;
  maxValidators?: number;
}

export function Step1FoundationScreen({
  initial,
  saving,
  onSave,
  onBack,
  onNext,
}: {
  initial?: Partial<FoundationState>;
  saving?: boolean;
  onSave: (state: FoundationState) => void;
  onBack?: () => void;
  onNext?: () => void;
}) {
  const [state, setState] = useState<FoundationState>({
    projectName: initial?.projectName || '',
    projectSlug: initial?.projectSlug || '',
    description: initial?.description || '',
    division: initial?.division || 'dapps',
    visibilityMode: initial?.visibilityMode || 'public',
    portMode: initial?.portMode || 'full_port',
    workspace: initial?.workspace || '',
    networkName: initial?.networkName || '',
    chainId: initial?.chainId || '',
    targetBlockMs: initial?.targetBlockMs,
    retentionDays: initial?.retentionDays,
    maxValidators: initial?.maxValidators,
  });

  const [disclosure, setDisclosure] = useState<'1' | '2' | '3' | '4'>('3');
  const [lang, setLang] = useState('en');
  const [showWsModal, setShowWsModal] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [liveSpecs, setLiveSpecs] = useState<{
    chain?: string;
    role?: string;
    status?: string;
    version?: string;
    bestHeight?: number;
    finalizedHeight?: number;
    currentEpoch?: number;
    currentRound?: number;
    validatorCount?: number;
  } | null>(null);

  useEffect(() => {
    if (state.portMode !== 'connect') return;
    let active = true;
    (async () => {
      const [nodesRes, consRes] = await Promise.all([
        fetchJson<unknown>('/api/explorer/nodes'),
        fetchJson<{
          consensus?: {
            bestHeight?: number;
            finalizedHeight?: number;
            currentEpoch?: number;
            currentRound?: number;
            validatorWeights?: unknown[];
          };
        }>('/api/explorer/consensus'),
      ]);
      if (!active) return;
      const nodes = extractArray<{
        chain?: string;
        role?: string;
        status?: string;
        version?: string;
        bestHeight?: number;
        finalizedHeight?: number;
      }>(nodesRes.data, ['nodes', 'items', 'data']);
      const primary = nodes[0];
      const cons = consRes.data?.consensus;
      setLiveSpecs({
        chain: primary?.chain,
        role: primary?.role,
        status: primary?.status,
        version: primary?.version,
        bestHeight: cons?.bestHeight ?? primary?.bestHeight,
        finalizedHeight: cons?.finalizedHeight ?? primary?.finalizedHeight,
        currentEpoch: cons?.currentEpoch,
        currentRound: cons?.currentRound,
        validatorCount: Array.isArray(cons?.validatorWeights) ? cons.validatorWeights.length : undefined,
      });
    })();
    return () => {
      active = false;
    };
  }, [state.portMode]);

  const divLabel =
    state.division === 'govt'
      ? 'Government Division'
      : state.division === 'enterprise'
      ? 'Enterprise Division'
      : 'dApps Division';

  return (
    <div className="st-studio-main">
      <section className="st-studio-bar" aria-label="Studio controls">
        <div className="st-studio-bar-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <h1 className="st-h2">Step 1: Foundation</h1>
            <span className="st-status-pill" style={{ background: '#145D00', color: '#FFFFFF' }}>
              <span className="st-status-dot" style={{ background: '#30B700' }} />
              <span>{divLabel}</span>
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div role="group" aria-label="Disclosure level" className="st-segmented">
                {[
                  { k: '1', label: '1 Template' },
                  { k: '2', label: '2 Outcomes' },
                  { k: '3', label: '3 Designer' },
                  { k: '4', label: '4 Blueprint' },
                ].map((item) => (
                  <button
                    key={item.k}
                    type="button"
                    className={`st-seg-btn${disclosure === item.k ? ' active' : ''}`}
                    onClick={() => setDisclosure(item.k as '1' | '2' | '3' | '4')}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <span className="cs-help">Controls how much technical detail is shown.</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <select
                aria-label="Language"
                className="cs-select"
                style={{ padding: '5px 10px', fontSize: 12 }}
                value={lang}
                onChange={(e) => setLang(e.target.value)}
              >
                <option value="en">EN - English</option>
                <option value="es">ES - Espanol</option>
                <option value="fr">FR - Francais</option>
              </select>
              <span className="cs-help">Interface language.</span>
            </div>
          </div>
        </div>
      </section>

      <div className="st-studio-content">
        <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <h2 className="st-title-lg">1. Visibility & Port Mode</h2>
            <p className="cs-help">
              Choose who can read the ledger and whether to attach to an existing network or provision a dedicated chain.
            </p>
          </div>

          <div className="st-grid-2" style={{ gap: 16 }}>
            <button
              type="button"
              className={`st-mode-card${state.portMode === 'connect' ? ' selected' : ''}`}
              aria-pressed={state.portMode === 'connect'}
              onClick={() => setState((s) => ({ ...s, portMode: 'connect' }))}
            >
              <div className="cs-between" style={{ width: '100%' }}>
                <span className="st-title-lg" style={{ fontSize: 16 }}>Connect</span>
                <span className="material-symbols-outlined" style={{ fontSize: 20, color: state.portMode === 'connect' ? 'var(--primary)' : 'var(--on-surface-variant)' }}>
                  {state.portMode === 'connect' ? 'check_circle' : 'link'}
                </span>
              </div>
              <p style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                Attach the application to an existing public or consortium network without managing validators.
              </p>
            </button>

            <button
              type="button"
              className={`st-mode-card${state.portMode === 'full_port' ? ' selected' : ''}`}
              aria-pressed={state.portMode === 'full_port'}
              onClick={() => setState((s) => ({ ...s, portMode: 'full_port' }))}
            >
              <div className="cs-between" style={{ width: '100%' }}>
                <span className="st-title-lg" style={{ fontSize: 16, color: state.portMode === 'full_port' ? 'var(--primary)' : 'var(--on-surface)' }}>Full Port</span>
                <span className="material-symbols-outlined" style={{ fontSize: 20, color: state.portMode === 'full_port' ? 'var(--primary)' : 'var(--on-surface-variant)' }}>
                  {state.portMode === 'full_port' ? 'check_circle' : 'dns'}
                </span>
              </div>
              <p style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                Provision a sovereign private blockchain with custom block timing, retention, and validator quorum.
              </p>
            </button>
          </div>
        </section>

        <section className="st-grid-12">
          <div className="st-card st-col-7" style={{ gap: 16 }}>
            <h2 className="st-title-lg">2. Project Details</h2>

            <label className="cs-field">
              <span className="cs-label">Project Name</span>
              <input
                type="text"
                className="cs-input"
                value={state.projectName}
                onChange={(e) => setState((s) => ({ ...s, projectName: e.target.value }))}
                placeholder="Enter project name"
              />
              <span className="cs-help">Human-readable name displayed across Studio and portals.</span>
            </label>

            <label className="cs-field">
              <span className="cs-label">Project Slug</span>
              <input
                type="text"
                className="cs-input font-mono"
                value={state.projectSlug || ''}
                onChange={(e) => setState((s) => ({ ...s, projectSlug: e.target.value }))}
                placeholder="project-slug"
              />
              <span className="cs-help">Used in API routes, smart contract namespaces, and deployment URLs.</span>
            </label>

            <div className="cs-field">
              <span className="cs-label">Workspace</span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <select
                  className="cs-select"
                  style={{ flex: 1, minWidth: 200 }}
                  value={state.division}
                  onChange={(e) => setState((s) => ({ ...s, division: e.target.value }))}
                >
                  <option value="dapps">dApps Workspace</option>
                  <option value="enterprise">Enterprise Workspace</option>
                  <option value="govt">Government Workspace</option>
                </select>
                <button type="button" className="st-btn-outline" onClick={() => setShowWsModal(true)}>
                  <span className="material-symbols-outlined" style={{ fontSize: 18 }}>add</span>
                  <span>New workspace</span>
                </button>
              </div>
              <span className="cs-help">Controls billing, team access, and shared validator clusters.</span>
            </div>

            <label className="cs-field">
              <span className="cs-label">Description</span>
              <textarea
                rows={3}
                className="cs-textarea"
                value={state.description}
                onChange={(e) => setState((s) => ({ ...s, description: e.target.value }))}
                placeholder="Plain summary included in the Deployment Manifest and audit exports."
              />
            </label>
          </div>

          <aside className="st-col-5" style={{ padding: 22, borderRadius: 12, background: 'var(--surface-container)', border: '1px solid var(--outline-variant)', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="cs-between">
              <h2 className="st-title-lg">
                {state.portMode === 'connect' ? '3. Connected Chain Specs' : '3. Network Properties'}
              </h2>
              <span className="material-symbols-outlined" style={{ fontSize: 20, color: 'var(--primary)' }}>
                {state.portMode === 'connect' ? 'link' : 'dns'}
              </span>
            </div>

            {state.portMode === 'connect' ? (
              <>
                <p className="cs-help">
                  In Connect mode, your application inherits the public chain&apos;s live protocol specifications and cannot override block timing, retention, or validator count.
                </p>
                <div className="st-card-inner" style={{ background: 'var(--surface-card)', gap: 8 }}>
                  <div className="cs-kv-list">
                    <div className="cs-kv-row">
                      <span className="cs-kv-key">Chain</span>
                      <span className="cs-kv-val">{liveSpecs?.chain || '-'}</span>
                    </div>
                    <div className="cs-kv-row">
                      <span className="cs-kv-key">Status</span>
                      <span className="cs-kv-val" style={{ textTransform: 'capitalize' }}>{liveSpecs?.status || '-'}</span>
                    </div>
                    <div className="cs-kv-row">
                      <span className="cs-kv-key">Version</span>
                      <span className="cs-kv-val font-mono">{liveSpecs?.version || '-'}</span>
                    </div>
                    <div className="cs-kv-row">
                      <span className="cs-kv-key">Best / Finalized</span>
                      <span className="cs-kv-val font-mono tabular-nums">
                        {liveSpecs?.bestHeight !== undefined ? `#${liveSpecs.bestHeight}` : '-'} / {liveSpecs?.finalizedHeight !== undefined ? `#${liveSpecs.finalizedHeight}` : '-'}
                      </span>
                    </div>
                    <div className="cs-kv-row">
                      <span className="cs-kv-key">Epoch / Round</span>
                      <span className="cs-kv-val font-mono tabular-nums">
                        {liveSpecs?.currentEpoch ?? '-'} / {liveSpecs?.currentRound ?? '-'}
                      </span>
                    </div>
                    <div className="cs-kv-row">
                      <span className="cs-kv-key">Active Validators</span>
                      <span className="cs-kv-val font-mono tabular-nums">{liveSpecs?.validatorCount ?? '-'}</span>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="st-card-inner" style={{ background: 'var(--surface-card)', gap: 6 }}>
                  <div className="cs-between">
                    <span className="cs-label">Block Interval</span>
                    <span className="font-mono tabular-nums" style={{ fontSize: 13, fontWeight: 600, color: 'var(--primary)' }}>
                      {state.targetBlockMs !== undefined ? `${(state.targetBlockMs / 1000).toFixed(1)}s` : '-'}
                    </span>
                  </div>
                  <input
                    type="number"
                    min={400}
                    step={100}
                    className="cs-input tabular-nums"
                    placeholder="Enter interval in ms"
                    value={state.targetBlockMs ?? ''}
                    onChange={(e) => setState((s) => ({ ...s, targetBlockMs: e.target.value ? Number(e.target.value) : undefined }))}
                  />
                  <span className="cs-help">How often new records are finalized.</span>
                </div>

                <div className="st-card-inner" style={{ background: 'var(--surface-card)', gap: 6 }}>
                  <div className="cs-between">
                    <span className="cs-label">History Retention</span>
                    <span className="font-mono tabular-nums" style={{ fontSize: 13, fontWeight: 600, color: 'var(--primary)' }}>
                      {state.retentionDays !== undefined ? `${state.retentionDays} days` : '-'}
                    </span>
                  </div>
                  <input
                    type="number"
                    min={1}
                    className="cs-input tabular-nums"
                    placeholder="Enter retention days"
                    value={state.retentionDays ?? ''}
                    onChange={(e) => setState((s) => ({ ...s, retentionDays: e.target.value ? Number(e.target.value) : undefined }))}
                  />
                  <span className="cs-help">How long full history stays hot-queryable before cold archival.</span>
                </div>

                <div className="st-card-inner" style={{ background: 'var(--surface-card)', gap: 6 }}>
                  <div className="cs-between">
                    <span className="cs-label">Validator Count</span>
                    <span className="font-mono tabular-nums" style={{ fontSize: 13, fontWeight: 600, color: 'var(--primary)' }}>
                      {state.maxValidators !== undefined ? `${state.maxValidators} nodes` : '-'}
                    </span>
                  </div>
                  <input
                    type="number"
                    min={1}
                    className="cs-input tabular-nums"
                    placeholder="Enter validator count"
                    value={state.maxValidators ?? ''}
                    onChange={(e) => setState((s) => ({ ...s, maxValidators: e.target.value ? Number(e.target.value) : undefined }))}
                  />
                  <span className="cs-help">Independent nodes signing each block.</span>
                </div>
              </>
            )}
          </aside>
        </section>
      </div>

      <footer className="st-l1-dock">
        {onBack ? (
          <button type="button" className="st-btn-outline" onClick={onBack}>
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>arrow_back</span>
            <span>Back</span>
          </button>
        ) : <span />}

        <div className="cs-row">
          <span className="cs-help">Next: Design modules in Step 2 (Blueprint)</span>
          <button
            type="button"
            className="st-btn-primary"
            disabled={saving}
            onClick={() => {
              onSave(state);
              if (onNext) onNext();
            }}
          >
            <span>{saving ? 'Saving...' : 'Save & Continue'}</span>
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>arrow_forward</span>
          </button>
        </div>
      </footer>

      {showWsModal ? (
        <Modal title="Create New Workspace" onClose={() => setShowWsModal(false)}>
          <div className="cs-stack-sm">
            <label className="cs-field">
              <span className="cs-label">Workspace Name</span>
              <input
                className="cs-input"
                value={newWsName}
                onChange={(e) => setNewWsName(e.target.value)}
                placeholder="e.g. Department of Transportation"
              />
            </label>
            <div className="cs-row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
              <button type="button" className="st-btn-outline" onClick={() => setShowWsModal(false)}>Cancel</button>
              <button
                type="button"
                className="st-btn-primary"
                onClick={() => {
                  setState((s) => ({ ...s, workspace: newWsName.trim() }));
                  setShowWsModal(false);
                }}
              >
                Create Workspace
              </button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
