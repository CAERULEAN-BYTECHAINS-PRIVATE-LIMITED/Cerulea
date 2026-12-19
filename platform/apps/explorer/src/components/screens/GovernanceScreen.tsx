'use client';

import React from 'react';
import { tExplorer, type ExplorerLocale } from '../../lib/i18n';

interface GovernanceScreenProps {
  items: Array<Record<string, unknown>>;
  selectedProposal: Record<string, unknown> | null;
  onSelectProposal: (proposal: Record<string, unknown>) => void;
  locale?: ExplorerLocale;
}

export default function GovernanceScreen({
  items,
  selectedProposal,
  onSelectProposal,
  locale = 'en',
}: GovernanceScreenProps) {
  const active = selectedProposal ?? items[0] ?? null;

  return (
    <>
      <section>
        <h1 className="exp-h1">{tExplorer('explorer.nav.governance', locale)}</h1>
        <p className="exp-sub">{tExplorer('explorer.governance.votes', locale)} · {tExplorer('explorer.governance.executed', locale)}</p>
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
                    <th scope="col">{tExplorer('explorer.col.proposal', locale)}</th>
                    <th scope="col">{tExplorer('explorer.col.class', locale)}</th>
                    <th scope="col" style={{ textAlign: 'right' }}>{tExplorer('explorer.col.outcome', locale)}</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((p) => {
                    const isSelected = active != null && String(p.id) === String(active.id);
                    const outcome = String(p.outcome ?? p.status ?? '');
                    return (
                      <tr
                        key={String(p.id)}
                        aria-selected={isSelected}
                        className={`clickable${isSelected ? ' selected' : ''}`}
                        onClick={() => onSelectProposal(p)}
                      >
                        <td>{String(p.title ?? p.id ?? '—')}</td>
                        <td><span className="exp-pill exp-pill-primary">{String(p.class ?? '—')}</span></td>
                        <td style={{ textAlign: 'right', fontSize: 12, fontWeight: 600 }} className={outcome.toLowerCase() === 'rejected' ? 'exp-text-error' : 'exp-text-primary'}>
                          {outcome || '—'}
                        </td>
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
                    <span className="mono exp-text-muted" style={{ fontSize: 12 }}>{String(active.id ?? '')}</span>
                    <h2 className="exp-h2" style={{ marginTop: 4 }}>{String(active.title ?? '—')}</h2>
                  </div>
                  <span className="exp-pill exp-pill-primary">{String(active.outcome ?? active.status ?? '—')}</span>
                </header>

                <div className="exp-grid-3">
                  <div className="exp-tile">
                    <span className="exp-tile-label">{tExplorer('explorer.col.quorum', locale)}</span>
                    <span className="exp-h3 tabular-nums">{active.quorumPct != null ? `${String(active.quorumPct)}%` : '—'}</span>
                  </div>
                  <div className="exp-tile">
                    <span className="exp-tile-label">{tExplorer('explorer.col.status', locale)}</span>
                    <span className="exp-h3">{String(active.status ?? '—')}</span>
                  </div>
                  <div className="exp-tile">
                    <span className="exp-tile-label">{tExplorer('explorer.col.updated', locale)}</span>
                    <span className="exp-tile-val tabular-nums">{String(active.updatedAt ?? '—')}</span>
                  </div>
                </div>

                <div>
                  <h3 className="exp-tile-label" style={{ marginBottom: 6 }}>{tExplorer('explorer.governance.votes', locale)}</h3>
                  <pre className="exp-pre">{JSON.stringify(active.votes ?? [], null, 2)}</pre>
                </div>

                <div>
                  <h3 className="exp-tile-label" style={{ marginBottom: 6 }}>{tExplorer('explorer.governance.executed', locale)}</h3>
                  <pre className="exp-pre">{JSON.stringify(active.executedChanges ?? [], null, 2)}</pre>
                </div>
              </article>
            </div>
          )}
        </section>
      )}
    </>
  );
}
