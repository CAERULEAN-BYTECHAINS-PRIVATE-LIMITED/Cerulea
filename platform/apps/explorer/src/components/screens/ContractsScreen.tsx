'use client';

import React from 'react';
import { tExplorer, type ExplorerLocale } from '../../lib/i18n';

interface ContractsScreenProps {
  items: Array<Record<string, unknown>>;
  selectedContract: Record<string, unknown> | null;
  onSelectContract: (contract: Record<string, unknown>) => void;
  locale?: ExplorerLocale;
}

export default function ContractsScreen({
  items,
  selectedContract,
  onSelectContract,
  locale = 'en',
}: ContractsScreenProps) {
  const active = selectedContract ?? items[0] ?? null;

  return (
    <>
      <section>
        <h1 className="exp-h1">{tExplorer('explorer.nav.contracts', locale)}</h1>
        <p className="exp-sub">{tExplorer('explorer.contracts.artefacts', locale)}</p>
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
                    <th scope="col">{tExplorer('explorer.col.name', locale)}</th>
                    <th scope="col">{tExplorer('explorer.col.substrate', locale)}</th>
                    <th scope="col" style={{ textAlign: 'right' }}>{tExplorer('explorer.col.status', locale)}</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((c) => {
                    const isSelected = active != null && String(c.id) === String(active.id);
                    return (
                      <tr
                        key={String(c.id)}
                        aria-selected={isSelected}
                        className={`clickable${isSelected ? ' selected' : ''}`}
                        onClick={() => onSelectContract(c)}
                      >
                        <td><span className="mono exp-text-primary" style={{ fontSize: 13 }}>{String(c.name ?? '—')}</span></td>
                        <td style={{ fontSize: 12 }}>{String(c.substrate ?? '—')}</td>
                        <td style={{ textAlign: 'right', fontSize: 12, fontWeight: 600 }} className="exp-text-primary">{String(c.status ?? '—')}</td>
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
                    <h2 className="exp-h2">{String(active.name ?? '—')}</h2>
                    <p className="mono exp-text-muted" style={{ fontSize: 12, margin: '4px 0 0', wordBreak: 'break-all' }}>{String(active.blueprintHash ?? '—')}</p>
                  </div>
                  <span className="exp-pill exp-pill-primary">{String(active.status ?? '—')}</span>
                </header>

                <div className="exp-grid-2">
                  <div className="exp-tile">
                    <span className="exp-tile-label">{tExplorer('explorer.col.substrate', locale)}</span>
                    <span className="exp-tile-val">{String(active.substrate ?? '—')}</span>
                  </div>
                  <div className="exp-tile">
                    <span className="exp-tile-label">{tExplorer('explorer.col.blueprintHash', locale)}</span>
                    <span className="exp-tile-val">{String(active.blueprintHash ?? '—').slice(0, 18)}</span>
                  </div>
                </div>

                <div>
                  <h3 className="exp-tile-label" style={{ marginBottom: 6 }}>{tExplorer('explorer.contracts.artefacts', locale)}</h3>
                  <pre className="exp-pre">{JSON.stringify(active.artefacts ?? {}, null, 2)}</pre>
                </div>
              </article>
            </div>
          )}
        </section>
      )}
    </>
  );
}
