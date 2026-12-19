'use client';

import React from 'react';
import { tExplorer, type ExplorerLocale } from '../../lib/i18n';

interface CollectionEntry {
  name: string;
  privacyClass: string;
  count: number;
}

interface RecordsScreenProps {
  collections: CollectionEntry[];
  items: Array<Record<string, unknown>>;
  selectedCollection: string;
  onSelectCollection: (name: string) => void;
  selectedRecord: Record<string, unknown> | null;
  onSelectRecord: (record: Record<string, unknown>) => void;
  onOpenInVerify: (record: Record<string, unknown>) => void;
  locale?: ExplorerLocale;
}

export default function RecordsScreen({
  collections,
  items,
  selectedCollection,
  onSelectCollection,
  selectedRecord,
  onSelectRecord,
  onOpenInVerify,
  locale = 'en',
}: RecordsScreenProps) {
  const active = selectedRecord ?? items[0] ?? null;

  return (
    <>
      <section>
        <h1 className="exp-h1">{tExplorer('explorer.nav.records', locale)}</h1>
        <p className="exp-sub">{tExplorer('explorer.records.collections', locale)} · {tExplorer('explorer.records.encrypted', locale)}</p>
      </section>

      {collections.length > 0 && (
        <section aria-label={tExplorer('explorer.records.collections', locale)} className="exp-grid-3">
          <button
            type="button"
            onClick={() => onSelectCollection('')}
            className={`exp-card exp-card-pad-sm${selectedCollection === '' ? ' exp-card-active' : ''}`}
            style={{ cursor: 'pointer', textAlign: 'left' }}
          >
            <h2 style={{ fontSize: 16, fontWeight: 600 }}>{tExplorer('explorer.records.allCollections', locale)}</h2>
          </button>
          {collections.map((c) => {
            const encrypted = c.privacyClass.toLowerCase().includes('encrypt');
            return (
              <button
                key={c.name}
                type="button"
                onClick={() => onSelectCollection(c.name)}
                className={`exp-card exp-card-pad-sm${selectedCollection === c.name ? ' exp-card-active' : ''}`}
                style={{ display: 'flex', flexDirection: 'column', gap: 10, cursor: 'pointer', textAlign: 'left' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: 8 }}>
                  <h2 style={{ fontSize: 16, fontWeight: 600 }}>{c.name}</h2>
                  <span className={encrypted ? 'exp-pill exp-pill-gold' : 'exp-pill exp-pill-primary'}>
                    {c.privacyClass}
                  </span>
                </div>
                <p className="exp-text-muted tabular-nums" style={{ fontSize: 12, margin: 0 }}>{c.count} records</p>
              </button>
            );
          })}
        </section>
      )}

      {items.length === 0 && !active ? (
        <div className="exp-card exp-card-pad">
          <p className="exp-text-muted" style={{ margin: 0 }}>{tExplorer('explorer.empty', locale)}</p>
        </div>
      ) : (
        <section className="exp-grid-12">
          <div className="exp-col-5">
            <div className="exp-table-wrap">
              <table className="exp-table">
                <thead>
                  <tr>
                    <th scope="col">{tExplorer('explorer.col.recordKey', locale)}</th>
                    <th scope="col" style={{ textAlign: 'right' }}>{tExplorer('explorer.col.privacyClass', locale)}</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((r, i) => {
                    const isSelected = active != null && String(r.recordKey) === String(active.recordKey) && String(r.collection) === String(active.collection);
                    return (
                      <tr
                        key={`${String(r.collection)}-${String(r.recordKey)}-${i}`}
                        aria-selected={isSelected}
                        className={`clickable${isSelected ? ' selected' : ''}`}
                        onClick={() => onSelectRecord(r)}
                      >
                        <td><span className="mono exp-text-primary" style={{ fontSize: 13 }}>{String(r.recordKey ?? '—')}</span></td>
                        <td style={{ textAlign: 'right', fontSize: 12 }}>{String(r.privacyClass ?? '—')}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {active && (
            <div className="exp-col-7">
              <article className="exp-card exp-card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingBottom: 14, borderBottom: '1px solid var(--c-outline-variant)' }}>
                  <div>
                    <span className="exp-text-muted" style={{ fontSize: 12, fontWeight: 600 }}>{String(active.collection ?? '—')}</span>
                    <h2 className="mono" style={{ fontSize: 14, margin: '4px 0 0' }}>{String(active.recordKey ?? '—')}</h2>
                  </div>
                  <span className={active.value === null ? 'exp-pill exp-pill-gold' : 'exp-pill exp-pill-primary'}>
                    {active.value === null ? tExplorer('explorer.records.encrypted', locale) : String(active.privacyClass ?? 'public')}
                  </span>
                </header>

                <div>
                  <h3 className="exp-tile-label" style={{ marginBottom: 6 }}>{tExplorer('explorer.col.content', locale)}</h3>
                  <pre className="exp-pre">
                    {active.value === null ? tExplorer('explorer.records.encrypted', locale) : JSON.stringify(active.value, null, 2)}
                  </pre>
                </div>

                <div>
                  <h3 className="exp-tile-label" style={{ marginBottom: 6 }}>{tExplorer('explorer.col.commitment', locale)}</h3>
                  <pre className="exp-pre">{String(active.commitment ?? '—')}</pre>
                </div>

                <div>
                  <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>{tExplorer('explorer.records.versionHistory', locale)}</h3>
                  <pre className="exp-pre">{JSON.stringify(active.versionHistory ?? [], null, 2)}</pre>
                </div>

                <div>
                  <button type="button" className="exp-btn-primary" onClick={() => onOpenInVerify(active)}>
                    {tExplorer('explorer.records.openInVerify', locale)}
                  </button>
                </div>
              </article>
            </div>
          )}
        </section>
      )}
    </>
  );
}
