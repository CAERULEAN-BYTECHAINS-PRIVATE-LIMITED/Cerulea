'use client';

import React from 'react';
import { tExplorer, type ExplorerLocale } from '../../lib/i18n';

interface ValidatorsScreenProps {
  items: Array<Record<string, unknown>>;
  selectedValidator: Record<string, unknown> | null;
  onSelectValidator: (validator: Record<string, unknown>) => void;
  locale?: ExplorerLocale;
}

function formatUptime(raw: unknown): string {
  if (raw == null || raw === '') return '—';
  const num = Number(raw);
  if (!Number.isFinite(num)) return '—';
  const pct = num > 100 ? num / 100 : num;
  return `${pct.toFixed(pct % 1 === 0 ? 0 : 2)}%`;
}

export default function ValidatorsScreen({
  items,
  selectedValidator,
  onSelectValidator,
  locale = 'en',
}: ValidatorsScreenProps) {
  const active = selectedValidator ?? items[0] ?? null;

  return (
    <>
      <section>
        <h1 className="exp-h1">{tExplorer('explorer.nav.validators', locale)}</h1>
        <p className="exp-sub">{tExplorer('explorer.validators.breakdown', locale)} · {tExplorer('explorer.validators.custody', locale)}</p>
      </section>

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
                    <th scope="col">{tExplorer('explorer.col.identity', locale)}</th>
                    <th scope="col" style={{ textAlign: 'right' }}>{tExplorer('explorer.col.standing', locale)}</th>
                    <th scope="col" style={{ textAlign: 'right' }}>{tExplorer('explorer.col.uptime', locale)}</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((v) => {
                    const isSelected = active != null && String(v.id) === String(active.id);
                    return (
                      <tr
                        key={String(v.id)}
                        aria-selected={isSelected}
                        className={`clickable${isSelected ? ' selected' : ''}`}
                        onClick={() => onSelectValidator(v)}
                      >
                        <td><span className="mono exp-text-primary" style={{ fontSize: 13 }}>{String(v.identity ?? v.id ?? '—')}</span></td>
                        <td style={{ textAlign: 'right' }} className="mono tabular-nums">{v.standing != null ? String(v.standing) : '—'}</td>
                        <td style={{ textAlign: 'right' }} className="mono tabular-nums">{formatUptime(v.uptimePct)}</td>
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
                <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingBottom: 14, borderBottom: '1px solid var(--c-outline-variant)' }}>
                  <div>
                    <h2 className="exp-h2">{String(active.identity ?? active.id ?? '—')}</h2>
                  </div>
                  <span className="exp-pill exp-pill-primary">
                    {tExplorer('explorer.col.standing', locale)}: {active.standing != null ? String(active.standing) : '—'}
                  </span>
                </header>

                <div className="exp-grid-4">
                  <div className="exp-tile">
                    <span className="exp-tile-label">{tExplorer('explorer.col.uptime', locale)}</span>
                    <span className="exp-h3 tabular-nums">{formatUptime(active.uptimePct)}</span>
                  </div>
                  <div className="exp-tile">
                    <span className="exp-tile-label">{tExplorer('explorer.col.authoredMissed', locale)}</span>
                    <span className="exp-h3 tabular-nums">{String(active.authoredBlocks ?? 0)} / {String(active.missedSlots ?? 0)}</span>
                  </div>
                  <div className="exp-tile">
                    <span className="exp-tile-label">{tExplorer('explorer.col.participation', locale)}</span>
                    <span className="exp-h3 tabular-nums">{active.participationPct != null ? `${String(active.participationPct)}%` : '—'}</span>
                  </div>
                  <div className="exp-tile">
                    <span className="exp-tile-label">{tExplorer('explorer.col.penalties', locale)}</span>
                    <span className="exp-h3 tabular-nums">{String(active.penalties ?? 0)}</span>
                  </div>
                </div>

                <div>
                  <h3 className="exp-tile-label" style={{ marginBottom: 6 }}>{tExplorer('explorer.validators.breakdown', locale)}</h3>
                  <pre className="exp-pre">{JSON.stringify(active.breakdown ?? {}, null, 2)}</pre>
                </div>

                <div>
                  <h3 className="exp-tile-label" style={{ marginBottom: 6 }}>{tExplorer('explorer.validators.custody', locale)}</h3>
                  <pre className="exp-pre">{JSON.stringify(active.custodyChallenges ?? {}, null, 2)}</pre>
                </div>
              </article>
            </div>
          )}
        </section>
      )}
    </>
  );
}
