'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { EmptyState, ErrorBanner, LoadingState } from './SharedStates';
import { extractArray, fetchJson } from './api';
import type { TemplateSummary } from './types';

export function TemplateGalleryScreen({
  division,
  onSelectTemplate,
  onBack,
}: {
  division?: string;
  onSelectTemplate: (template: TemplateSummary) => void;
  onBack?: () => void;
}) {
  const [templates, setTemplates] = useState<TemplateSummary[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const qs = division ? `?division=${encodeURIComponent(division)}` : '';
    const res = await fetchJson<unknown>(`/api/templates${qs}`);
    if (!res.ok) {
      setError(res.error || 'Could not load templates from Cerulea APIs.');
      setTemplates([]);
    } else {
      const rawList = extractArray<Record<string, unknown>>(res.data, ['templates', 'items', 'data']);
      setTemplates(
        rawList.map((raw) => ({
          ...(raw as unknown as TemplateSummary),
          id: String(raw.id ?? ''),
          name: String(raw.name ?? raw.title ?? raw.id ?? ''),
          category: typeof raw.category === 'string' ? raw.category : typeof raw.area === 'string' ? raw.area : undefined,
          description: typeof raw.description === 'string' ? raw.description : undefined,
          division: typeof raw.division === 'string' ? raw.division : undefined,
          modules: Array.isArray(raw.preinstalledModules) && raw.preinstalledModules.length > 0
            ? Array.from(new Set([...(raw.preinstalledModules as string[]), ...(Array.isArray(raw.modules) ? (raw.modules as string[]) : [])]))
            : Array.isArray(raw.modules)
            ? (raw.modules as string[])
            : [],
        })),
      );
    }
    setLoading(false);
  }, [division]);

  useEffect(() => {
    void load();
  }, [load]);

  const categories = ['All', ...Array.from(new Set(templates.map((t) => t.category).filter(Boolean) as string[]))];

  const filtered = templates.filter((t) => {
    const matchCat = categoryFilter === 'All' || t.category === categoryFilter;
    const q = query.trim().toLowerCase();
    const matchQ =
      !q ||
      (t.name || '').toLowerCase().includes(q) ||
      (t.category || '').toLowerCase().includes(q) ||
      (t.description || '').toLowerCase().includes(q);
    return matchCat && matchQ;
  });

  const toggleCompare = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 3 ? [...prev, id] : [...prev.slice(1), id],
    );
  };

  const compared = templates.filter((t) => selectedIds.includes(t.id));

  return (
    <main className="st-main">
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="st-eyebrow">Browse Templates</span>
          <h1 className="st-h1">Template Gallery</h1>
          <p style={{ fontSize: 14, color: 'var(--on-surface-variant)' }}>
            Filter by category or search keyword. Select up to 3 templates to compare side by side.
          </p>
        </div>
        <div className="cs-row">
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--on-surface-variant)' }} className="tabular-nums">
            Showing {filtered.length} of {templates.length} templates
          </span>
          {onBack ? (
            <button type="button" className="st-btn-outline" onClick={onBack}>Back to Doors</button>
          ) : null}
        </div>
      </div>

      <section className="st-card" style={{ padding: 20, gap: 14 }}>
        <div className="st-grid-12" style={{ gap: 12 }}>
          <label className="st-col-6" style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <span className="material-symbols-outlined" style={{ position: 'absolute', left: 12, fontSize: 18, color: 'var(--on-surface-variant)', pointerEvents: 'none' }}>search</span>
            <input
              type="search"
              className="cs-input"
              style={{ paddingLeft: 38 }}
              placeholder="Search templates..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <select className="cs-select st-col-3" aria-label="Filter by division" defaultValue={division || 'all'} disabled>
            <option value="all">All Divisions</option>
            <option value="dapps">dApps</option>
            <option value="enterprise">Enterprise</option>
            <option value="govt">Government</option>
          </select>
          <button type="button" className="st-btn-outline st-col-3" onClick={load}>
            Refresh catalogue
          </button>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`st-pill-chip${categoryFilter === cat ? ' active' : ''}`}
              onClick={() => setCategoryFilter(cat)}
            >
              {cat === 'All' ? 'All Categories' : cat}
            </button>
          ))}
        </div>
      </section>

      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      {loading ? (
        <LoadingState message="Loading templates..." />
      ) : filtered.length === 0 ? (
        <EmptyState icon="grid_view" title="No templates returned" description="No templates matched this filter from Cerulea APIs." />
      ) : (
        <>
          <section className="st-grid-2">
            {filtered.map((tpl) => {
              const checked = selectedIds.includes(tpl.id);
              return (
                <article key={tpl.id} className={`st-card${checked ? ' st-card-selected-plain' : ''}`}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span className="st-status-pill" style={{ background: '#145D00', color: '#FFFFFF' }}>
                          {tpl.category || 'Template'}
                        </span>
                        {tpl.division ? (
                          <span className="st-status-pill" style={{ background: 'var(--surface-container)', color: 'var(--on-surface)' }}>
                            {tpl.division}
                          </span>
                        ) : null}
                      </div>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>
                        <input type="checkbox" checked={checked} onChange={() => toggleCompare(tpl.id)} />
                        <span>Compare</span>
                      </label>
                    </div>
                    <h2 className="st-title-lg">{tpl.name}</h2>
                    <p style={{ fontSize: 14, color: 'var(--on-surface-variant)' }}>
                      {tpl.description || '-'}
                    </p>
                  </div>
                  <footer className="st-card-footer">
                    <span style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                      {tpl.modules?.length ?? 0} modules
                    </span>
                    <button type="button" className="st-btn-primary" onClick={() => onSelectTemplate(tpl)}>
                      Use Template
                    </button>
                  </footer>
                </article>
              );
            })}
          </section>

          {compared.length > 0 ? (
            <section className="st-card">
              <div className="cs-between">
                <h2 className="st-title-lg">Side-by-Side Comparison ({compared.length} Selected)</h2>
                <button type="button" className="st-btn-outline" onClick={() => setSelectedIds([])}>Clear</button>
              </div>
              <div className="cs-table-wrap">
                <table className="cs-table">
                  <thead>
                    <tr>
                      <th>Attribute</th>
                      {compared.map((c) => <th key={c.id}>{c.name}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={{ fontWeight: 600 }}>Category</td>
                      {compared.map((c) => <td key={c.id}>{c.category || '-'}</td>)}
                    </tr>
                    <tr>
                      <td style={{ fontWeight: 600 }}>Division</td>
                      {compared.map((c) => <td key={c.id}>{c.division || '-'}</td>)}
                    </tr>
                    <tr>
                      <td style={{ fontWeight: 600 }}>Entities</td>
                      {compared.map((c) => <td key={c.id} className="tabular-nums">{c.entities ?? '-'}</td>)}
                    </tr>
                    <tr>
                      <td style={{ fontWeight: 600 }}>Workflows</td>
                      {compared.map((c) => <td key={c.id} className="tabular-nums">{c.workflows ?? '-'}</td>)}
                    </tr>
                    <tr>
                      <td style={{ fontWeight: 600 }}>Posture</td>
                      {compared.map((c) => <td key={c.id}>{c.posture || '-'}</td>)}
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </>
      )}
    </main>
  );
}
