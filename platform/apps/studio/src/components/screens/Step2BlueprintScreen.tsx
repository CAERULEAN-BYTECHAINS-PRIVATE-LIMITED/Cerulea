'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { EmptyState, ErrorBanner, LoadingState, Modal } from './SharedStates';
import { extractArray, fetchJson } from './api';
import type { ModuleItem } from './types';

type LinkType = 'feeds' | 'requires' | 'triggers' | 'governs';

const LINK_TYPE_LABELS: Record<LinkType, string> = {
  feeds: 'Feeds (data handoff)',
  requires: 'Requires (hard dependency)',
  triggers: 'Triggers (event action)',
  governs: 'Governs (policy rule)',
};

const LINK_BADGE_COLORS: Record<LinkType, { bg: string; color: string; short: string }> = {
  requires: { bg: '#004AAD', color: '#FFFFFF', short: 'Requires' },
  feeds: { bg: '#EEC000', color: '#231A00', short: 'Feeds' },
  triggers: { bg: '#30B700', color: '#001D32', short: 'Triggers' },
  governs: { bg: 'var(--surface-container-high)', color: 'var(--on-surface)', short: 'Governs' },
};

const MAX_HISTORY = 50;

export function Step2BlueprintScreen({
  selectedModules = [],
  onChangeModules,
  onNext,
  onPrev,
}: {
  selectedModules?: string[];
  onChangeModules: (modules: string[]) => void;
  onNext?: () => void;
  onPrev?: () => void;
}) {
  const [modules, setModules] = useState<ModuleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [zoom, setZoom] = useState(100);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<ModuleItem | null>(null);
  const [linkTypes, setLinkTypes] = useState<Record<string, LinkType>>({});
  const [past, setPast] = useState<string[][]>([]);
  const [future, setFuture] = useState<string[][]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchJson<unknown>('/api/modules');
    if (!res.ok) {
      setError(res.error || 'Could not load module catalogue.');
      setModules([]);
    } else {
      const rawItems = extractArray<Record<string, unknown>>(res.data, ['modules', 'items', 'data']);
      setModules(
        rawItems
          .map((raw) => ({
            id: String(raw.id ?? raw.moduleId ?? ''),
            name: String(raw.name ?? raw.title ?? raw.moduleId ?? ''),
            category: typeof raw.category === 'string' ? raw.category : undefined,
            description:
              typeof raw.description === 'string'
                ? raw.description
                : typeof raw.blurb === 'string'
                ? raw.blurb
                : undefined,
            division: typeof raw.division === 'string' ? raw.division : undefined,
            dependencies: Array.isArray(raw.dependencies)
              ? (raw.dependencies as string[])
              : Array.isArray(raw.dependsOn)
              ? (raw.dependsOn as string[])
              : undefined,
          }))
          .filter((m) => Boolean(m.id)),
      );
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const moduleById = useMemo(() => {
    const map = new Map<string, ModuleItem>();
    for (const m of modules) map.set(m.id, m);
    return map;
  }, [modules]);

  const filtered = modules.filter((m) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      (m.name || '').toLowerCase().includes(q) ||
      (m.category || '').toLowerCase().includes(q) ||
      (m.description || '').toLowerCase().includes(q) ||
      m.id.toLowerCase().includes(q)
    );
  });

  const placed = useMemo(
    () => selectedModules.map((id) => moduleById.get(id)).filter((m): m is ModuleItem => Boolean(m)),
    [selectedModules, moduleById],
  );
  const active = (activeId ? moduleById.get(activeId) : undefined) || placed[0] || null;

  // Compute real links & missing dependencies strictly from catalogue `dependsOn` metadata
  const { linkCount, missingDep } = useMemo(() => {
    const placedSet = new Set(selectedModules);
    let links = 0;
    let firstMissing: { from: ModuleItem; missingId: string; missingName: string } | null = null;
    for (const mod of placed) {
      for (const depId of mod.dependencies ?? []) {
        if (placedSet.has(depId)) {
          links += 1;
        } else if (!firstMissing) {
          const depMod = moduleById.get(depId);
          firstMissing = {
            from: mod,
            missingId: depId,
            missingName: depMod?.name || depId,
          };
        }
      }
    }
    return { linkCount: links, missingDep: firstMissing };
  }, [placed, selectedModules, moduleById]);

  const commitModules = (next: string[]) => {
    setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), selectedModules]);
    setFuture([]);
    onChangeModules(next);
  };

  const addMod = (id: string) => {
    if (!selectedModules.includes(id)) {
      commitModules([...selectedModules, id]);
    }
    setActiveId(id);
  };

  const handleUndo = () => {
    if (past.length === 0) return;
    const prev = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [selectedModules, ...f]);
    onChangeModules(prev);
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, selectedModules]);
    onChangeModules(next);
  };

  const confirmRemove = () => {
    if (!removeTarget) return;
    commitModules(selectedModules.filter((x) => x !== removeTarget.id));
    if (activeId === removeTarget.id) setActiveId(null);
    setRemoveTarget(null);
  };

  const detachedLinkCount = removeTarget
    ? (removeTarget.dependencies ?? []).filter((d) => selectedModules.includes(d)).length +
      placed.filter((m) => (m.dependencies ?? []).includes(removeTarget.id)).length
    : 0;

  return (
    <div className="st-studio-main" style={{ display: 'flex', flexDirection: 'column', minHeight: 'calc(100vh - 64px)' }}>
      {/* Canvas Toolbar: Undo/Redo, Zoom, Spotlight, Read-back */}
      <section className="st-studio-bar" style={{ padding: '12px 24px' }}>
        <div className="st-studio-bar-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1 className="st-title-lg">Step 2: Blueprint</h1>
            <div className="st-segmented" style={{ alignItems: 'center' }}>
              <button
                type="button"
                className="st-seg-btn"
                aria-label="Undo (50 steps)"
                disabled={past.length === 0}
                onClick={handleUndo}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 16 }}>undo</span>
              </button>
              <button
                type="button"
                className="st-seg-btn"
                aria-label="Redo"
                disabled={future.length === 0}
                onClick={handleRedo}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 16 }}>redo</span>
              </button>
              <span className="cs-help tabular-nums" style={{ padding: '0 6px', fontSize: 11 }}>
                {past.length}/{MAX_HISTORY}
              </span>
            </div>
            <div className="st-segmented font-mono" style={{ fontSize: 12, alignItems: 'center', gap: 6, padding: '4px 10px' }}>
              <button type="button" className="st-seg-btn" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(60, z - 10))}>-</button>
              <span className="tabular-nums">{zoom}%</span>
              <button type="button" className="st-seg-btn" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(140, z + 10))}>+</button>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <label style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <span className="material-symbols-outlined" style={{ position: 'absolute', left: 8, fontSize: 16, color: 'var(--on-surface-variant)' }}>search</span>
              <input
                type="search"
                className="cs-input"
                style={{ paddingLeft: 30, paddingTop: 5, paddingBottom: 5, width: 200, fontSize: 12 }}
                placeholder="Spotlight module..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <span className="st-status-pill" style={{ background: 'var(--surface-container)', color: 'var(--on-surface)' }}>
              {placed.length} modules · {linkCount} links
            </span>
          </div>
        </div>
      </section>

      {/* One-Action Dependency Notice Banner (only shown when real missing dependency exists) */}
      {missingDep ? (
        <div
          role="alert"
          style={{
            background: 'var(--secondary-container)',
            color: 'var(--on-secondary-container)',
            padding: '8px 24px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            borderBottom: '1px solid var(--outline-variant)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>warning</span>
            <span>
              <strong>Dependency notice:</strong> {missingDep.from.name} requires <strong>{missingDep.missingName}</strong>.
            </span>
          </div>
          <button
            type="button"
            className="cs-btn cs-btn-primary cs-btn-sm"
            onClick={() => addMod(missingDep.missingId)}
          >
            Add Link Automatically
          </button>
        </div>
      ) : null}

      {error ? (
        <div style={{ padding: '12px 24px' }}>
          <ErrorBanner message={error} onRetry={load} />
        </div>
      ) : null}

      {/* 3-Pane Blueprint: Outcome Catalogue | Dot-Grid Canvas | Right Inspector */}
      <div className="st-3pane" style={{ flex: 1, minHeight: 540 }}>
        {/* Left: Outcome Catalogue */}
        <aside className="st-pane-side" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <h2 className="st-title-lg" style={{ fontSize: 16 }}>Outcome Catalogue</h2>
            <p className="cs-help">Click to place an outcome module onto the 20 px snap grid.</p>
          </div>

          {loading ? (
            <LoadingState message="Loading catalogue..." />
          ) : filtered.length === 0 ? (
            <EmptyState icon="extension" title="No modules returned" />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, overflowY: 'auto', flex: 1, maxHeight: 'calc(100vh - 290px)', paddingRight: 4 }}>
              {filtered.map((mod) => {
                const added = selectedModules.includes(mod.id);
                return (
                  <div
                    key={mod.id}
                    className="st-card-inner"
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '10px 12px',
                      background: added ? 'var(--surface-low)' : 'var(--surface-card)',
                      cursor: 'pointer',
                    }}
                    onClick={() => setActiveId(mod.id)}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--on-surface)' }} className="cs-truncate">
                        {mod.name}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--on-surface-variant)' }} className="cs-truncate">
                        {mod.category || '-'}
                      </div>
                    </div>
                    {added ? (
                      <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--success-dark)', flexShrink: 0 }}>Added</span>
                    ) : (
                      <button
                        type="button"
                        className="cs-btn cs-btn-primary cs-btn-sm"
                        style={{ flexShrink: 0 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          addMod(mod.id);
                        }}
                      >
                        + Add
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Link Legend (4 link types) */}
          <div style={{ marginTop: 'auto', paddingTop: 12, borderTop: '1px solid var(--outline-variant)' }}>
            <span className="cs-help" style={{ fontWeight: 600, display: 'block', marginBottom: 6 }}>Link Types</span>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 11 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 14, height: 2, background: '#004AAD' }} />Requires</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 14, borderTop: '2px dashed #EEC000' }} />Feeds</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 14, borderTop: '2px dotted #30B700' }} />Triggers</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 14, height: 3, background: '#737784' }} />Governs</span>
            </div>
          </div>
        </aside>

        {/* Center: Dot-Grid Module Canvas */}
        <section
          aria-label="Blueprint module canvas"
          className="st-dot-grid"
          style={{ padding: 24, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 20, overflow: 'auto' }}
        >
          {placed.length === 0 ? (
            <EmptyState
              icon="account_tree"
              title="Canvas is empty"
              description="Add outcome modules from the catalogue on the left to build the Blueprint graph."
            />
          ) : (
            <div
              className="st-grid-2"
              style={{
                gap: 20,
                alignItems: 'start',
                transform: `scale(${zoom / 100})`,
                transformOrigin: 'top left',
              }}
            >
              {placed.map((mod, idx) => {
                const isSelected = active?.id === mod.id;
                const lt = linkTypes[mod.id] || 'requires';
                const badgeStyle = LINK_BADGE_COLORS[lt];
                const firstDepId = (mod.dependencies ?? [])[0];
                const firstDepName = firstDepId ? moduleById.get(firstDepId)?.name || firstDepId : null;
                return (
                  <article
                    key={mod.id}
                    className="st-card"
                    style={{
                      padding: 16,
                      gap: 8,
                      cursor: 'pointer',
                      border: isSelected ? '2px solid var(--primary)' : '1px solid var(--outline-variant)',
                    }}
                    onClick={() => setActiveId(mod.id)}
                  >
                    <div className="cs-between" style={{ gap: 8 }}>
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: 6,
                          fontSize: 11,
                          fontWeight: 600,
                          background: badgeStyle.bg,
                          color: badgeStyle.color,
                        }}
                      >
                        {mod.category || '-'}
                      </span>
                      <span className="font-mono" style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>
                        x:{120 + (idx % 2) * 320} y:{80 + Math.floor(idx / 2) * 180}
                      </span>
                    </div>
                    <h3 className="st-title-lg" style={{ fontSize: 16 }}>{mod.name}</h3>
                    <p style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>{mod.description || '-'}</p>
                    {firstDepName ? (
                      <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--primary)' }}>
                        {badgeStyle.short} → {firstDepName}
                      </span>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}

          {/* Read-back Summary + Minimap */}
          <div className="cs-between" style={{ alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
            <div className="st-card" style={{ padding: 14, maxWidth: 460, gap: 4 }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--primary)' }}>Read-back summary</span>
              <p style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                {placed.length === 0
                  ? 'No modules selected yet.'
                  : `${placed.length} modules placed: ${placed.map((m) => m.name).join(', ')}.`}
              </p>
            </div>
            <div aria-label="Canvas minimap" className="st-card" style={{ width: 132, height: 84, padding: 8, gap: 4 }}>
              <span style={{ fontSize: 10, fontWeight: 600, color: 'var(--on-surface-variant)' }}>Minimap</span>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, flex: 1 }}>
                {placed.slice(0, 4).map((m, i) => (
                  <span
                    key={m.id}
                    style={{
                      borderRadius: 3,
                      background: i % 4 === 0
                        ? 'rgba(0, 74, 173, 0.4)'
                        : i % 4 === 1
                        ? 'rgba(48, 183, 0, 0.4)'
                        : i % 4 === 2
                        ? 'rgba(238, 192, 0, 0.45)'
                        : 'rgba(115, 119, 132, 0.4)',
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Right: Inspector */}
        <aside className="st-pane-right" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="cs-between" style={{ gap: 8 }}>
              <h2 className="st-title-lg" style={{ fontSize: 15 }}>
                {active ? `Inspector: ${active.name}` : 'Inspector'}
              </h2>
              {active ? (
                <span className="font-mono cs-truncate" style={{ fontSize: 11, color: 'var(--primary)', maxWidth: 110 }} title={active.id}>
                  {active.id}
                </span>
              ) : null}
            </div>

            {!active ? (
              <p className="cs-help">Select a placed module card to inspect its metadata and dependencies.</p>
            ) : (
              <>
                <div className="cs-kv-list">
                  <div className="cs-kv-row">
                    <span className="cs-kv-key">Category</span>
                    <span className="cs-kv-val">{active.category || '-'}</span>
                  </div>
                  <div className="cs-kv-row">
                    <span className="cs-kv-key">Division</span>
                    <span className="cs-kv-val">{active.division || '-'}</span>
                  </div>
                  <div className="cs-kv-row">
                    <span className="cs-kv-key">Dependencies</span>
                    <span className="cs-kv-val">
                      {active.dependencies?.length
                        ? active.dependencies.map((d) => moduleById.get(d)?.name || d).join(', ')
                        : 'None'}
                    </span>
                  </div>
                </div>

                {selectedModules.includes(active.id) ? (
                  <label className="cs-field">
                    <span className="cs-label">Outgoing Link Type</span>
                    <select
                      className="cs-select"
                      value={linkTypes[active.id] || 'requires'}
                      onChange={(e) =>
                        setLinkTypes((prev) => ({
                          ...prev,
                          [active.id]: e.target.value as LinkType,
                        }))
                      }
                    >
                      {(Object.keys(LINK_TYPE_LABELS) as LinkType[]).map((k) => (
                        <option key={k} value={k}>
                          {LINK_TYPE_LABELS[k]}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </>
            )}
          </div>

          {active && selectedModules.includes(active.id) ? (
            <button
              type="button"
              className="st-btn-outline"
              style={{ width: '100%', color: 'var(--error)', borderColor: 'var(--error)' }}
              onClick={() => setRemoveTarget(active)}
            >
              Remove Module
            </button>
          ) : null}
        </aside>
      </div>

      <footer className="st-l1-dock">
        {onPrev ? <button type="button" className="st-btn-outline" onClick={onPrev}>Back</button> : <span />}
        {onNext ? <button type="button" className="st-btn-primary" onClick={onNext}>Next: Data Schema</button> : null}
      </footer>

      {removeTarget ? (
        <Modal title={`Remove ${removeTarget.name} module?`} onClose={() => setRemoveTarget(null)}>
          <p style={{ fontSize: 14, color: 'var(--on-surface-variant)', marginBottom: 16 }}>
            Removing this module will detach {detachedLinkCount} {detachedLinkCount === 1 ? 'link' : 'links'} in the current Blueprint draft.
          </p>
          <div className="cs-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="st-btn-outline" onClick={() => setRemoveTarget(null)}>Cancel</button>
            <button type="button" className="cs-btn cs-btn-danger" onClick={confirmRemove}>Remove Module</button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
