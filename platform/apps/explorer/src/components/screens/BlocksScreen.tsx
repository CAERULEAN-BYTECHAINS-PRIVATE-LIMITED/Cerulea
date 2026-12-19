'use client';

import React from 'react';
import Link from 'next/link';
import { tExplorer, type ExplorerLocale } from '../../lib/i18n';

interface BlocksScreenProps {
  blocks: Array<Record<string, unknown>>;
  selectedBlock: Record<string, unknown> | null;
  onSelectBlock?: (block: Record<string, unknown>) => void;
  locale?: ExplorerLocale;
}

export default function BlocksScreen({
  blocks,
  selectedBlock,
  onSelectBlock,
  locale = 'en',
}: BlocksScreenProps) {
  const active = selectedBlock ?? blocks[0] ?? null;
  const activeIndex = active ? blocks.findIndex((b) => String(b.height) === String(active.height)) : -1;

  return (
    <>
      <section className="exp-page-head">
        <div>
          <h1 className="exp-h1">{tExplorer('explorer.nav.blocks', locale)}</h1>
          <p className="exp-sub">{tExplorer('explorer.col.domainRoots', locale)} · {tExplorer('explorer.col.commitWeight', locale)}</p>
        </div>
        {blocks.length > 1 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="exp-btn-secondary"
              disabled={activeIndex <= 0}
              onClick={() => activeIndex > 0 && onSelectBlock?.(blocks[activeIndex - 1])}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">chevron_left</span>
              {tExplorer('explorer.tx.newerBlocks', locale)}
            </button>
            <button
              type="button"
              className="exp-btn-secondary"
              disabled={activeIndex < 0 || activeIndex >= blocks.length - 1}
              onClick={() => activeIndex >= 0 && activeIndex < blocks.length - 1 && onSelectBlock?.(blocks[activeIndex + 1])}
            >
              {tExplorer('explorer.tx.olderBlocks', locale)}
              <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">chevron_right</span>
            </button>
          </div>
        )}
      </section>

      {blocks.length === 0 && !active ? (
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
                    <th scope="col">{tExplorer('explorer.col.height', locale)}</th>
                    <th scope="col">{tExplorer('explorer.col.author', locale)}</th>
                    <th scope="col" style={{ textAlign: 'right' }}>{tExplorer('explorer.col.txCount', locale)}</th>
                    <th scope="col" style={{ textAlign: 'right' }}>{tExplorer('explorer.col.commitWeight', locale)}</th>
                  </tr>
                </thead>
                <tbody>
                  {blocks.map((b) => {
                    const isSelected = active != null && String(b.height) === String(active.height);
                    return (
                      <tr
                        key={String(b.height)}
                        aria-selected={isSelected}
                        className={`clickable${isSelected ? ' selected' : ''}`}
                        onClick={() => onSelectBlock?.(b)}
                      >
                        <td><span className="mono exp-text-primary tabular-nums" style={{ fontSize: 13, fontWeight: 500 }}>#{String(b.height)}</span></td>
                        <td><span className="mono" style={{ fontSize: 12 }}>{b.author ? String(b.author) : '—'}</span></td>
                        <td style={{ textAlign: 'right' }} className="tabular-nums">{String(b.txCount ?? 0)}</td>
                        <td style={{ textAlign: 'right' }} className="mono tabular-nums">{b.commitWeight != null ? `${String(b.commitWeight)}%` : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {active && (
            <div className="exp-col-7">
              <article className="exp-card exp-card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16, paddingBottom: 16, borderBottom: '1px solid var(--c-outline-variant)' }}>
                  <div>
                    <h2 className="exp-h2 tabular-nums">#{String(active.height)}</h2>
                    <p className="mono exp-text-muted" style={{ fontSize: 12, margin: '4px 0 0', wordBreak: 'break-all' }}>{String(active.hash ?? '—')}</p>
                  </div>
                  <Link href={`/blocks/${encodeURIComponent(String(active.height))}`} className="exp-pill exp-pill-primary" style={{ textDecoration: 'none' }}>
                    /blocks/{String(active.height)} →
                  </Link>
                </header>

                <div className="exp-grid-2">
                  <div className="exp-tile">
                    <span className="exp-tile-label">{tExplorer('explorer.col.author', locale)}</span>
                    <span className="exp-tile-val exp-text-primary">{active.author ? String(active.author) : '—'}</span>
                  </div>
                  <div className="exp-tile">
                    <span className="exp-tile-label">{tExplorer('explorer.col.slotRank', locale)}</span>
                    <span className="exp-tile-val tabular-nums">{active.slotRank != null ? String(active.slotRank) : '—'}</span>
                  </div>
                  <div className="exp-tile">
                    <span className="exp-tile-label">{tExplorer('explorer.col.committee', locale)}</span>
                    <span className="exp-tile-val tabular-nums">
                      {Array.isArray(active.committee) && active.committee.length > 0 ? active.committee.join(', ') : '—'}
                    </span>
                  </div>
                  <div className="exp-tile">
                    <span className="exp-tile-label">{tExplorer('explorer.col.timestamp', locale)}</span>
                    <span className="exp-tile-val tabular-nums">{String(active.timestamp ?? '—')}</span>
                  </div>
                  <div className="exp-tile">
                    <span className="exp-tile-label">{tExplorer('explorer.col.txCount', locale)}</span>
                    <span className="exp-tile-val tabular-nums">{String(active.txCount ?? 0)}</span>
                  </div>
                  <div className="exp-tile">
                    <span className="exp-tile-label">{tExplorer('explorer.col.commitWeight', locale)}</span>
                    <span className="exp-tile-val tabular-nums">{active.commitWeight != null ? `${String(active.commitWeight)}%` : '—'}</span>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <h3 style={{ fontSize: 16, fontWeight: 600 }}>{tExplorer('explorer.col.domainRoots', locale)}</h3>
                  <div className="exp-kv-box">
                    {Array.isArray(active.domainRoots) && active.domainRoots.length > 0 ? (
                      active.domainRoots.map((root, idx) => (
                        <div key={`${String(root)}-${idx}`} className="exp-kv-row">
                          <span className="mono" style={{ fontSize: 12 }}>{String(root)}</span>
                        </div>
                      ))
                    ) : (
                      <div className="exp-kv-row">
                        <span className="exp-text-muted" style={{ fontSize: 12 }}>{tExplorer('explorer.empty', locale)}</span>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            </div>
          )}
        </section>
      )}
    </>
  );
}
