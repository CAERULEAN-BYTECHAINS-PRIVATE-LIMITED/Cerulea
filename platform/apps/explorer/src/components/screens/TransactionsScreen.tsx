'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { tExplorer, type ExplorerLocale } from '../../lib/i18n';

interface TransactionsScreenProps {
  transactions: Array<Record<string, unknown>>;
  bridgeMessages: Array<Record<string, unknown>>;
  selectedTx: Record<string, unknown> | null;
  onSelectTx?: (tx: Record<string, unknown>) => void;
  fromBlock?: number;
  onFromBlockChange?: (next: number) => void;
  locale?: ExplorerLocale;
}

export default function TransactionsScreen({
  transactions,
  bridgeMessages,
  selectedTx,
  onSelectTx,
  fromBlock = 0,
  onFromBlockChange,
  locale = 'en',
}: TransactionsScreenProps) {
  const [actor, setActor] = useState('');
  const [action, setAction] = useState('');
  const [block, setBlock] = useState('');
  const [status, setStatus] = useState('');
  const [showPrivate, setShowPrivate] = useState(true);

  const filtered = useMemo(() => {
    return transactions.filter((tx) => {
      if (actor && !String(tx.actor ?? '').toLowerCase().includes(actor.toLowerCase())) return false;
      if (action && !String(tx.action ?? '').toLowerCase().includes(action.toLowerCase())) return false;
      if (block && String(tx.block ?? '') !== block.trim()) return false;
      if (status && String(tx.status ?? '') !== status) return false;
      return true;
    });
  }, [transactions, actor, action, block, status]);

  const active = selectedTx ?? filtered[0] ?? null;

  return (
    <>
      <section className="exp-page-head">
        <div>
          <h1 className="exp-h1">{tExplorer('explorer.nav.transactions', locale)}</h1>
          <p className="exp-sub">{tExplorer('explorer.bridge.title', locale)}</p>
        </div>
        {onFromBlockChange && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button type="button" className="exp-btn-secondary" onClick={() => onFromBlockChange(Math.max(0, fromBlock - 1))}>
              {tExplorer('explorer.tx.olderBlocks', locale)}
            </button>
            {fromBlock > 0 && (
              <button type="button" className="exp-btn-secondary" onClick={() => onFromBlockChange(fromBlock + 1)}>
                {tExplorer('explorer.tx.newerBlocks', locale)}
              </button>
            )}
          </div>
        )}
      </section>

      <section className="exp-grid-4">
        <input className="exp-input" placeholder={tExplorer('explorer.tx.filterActor', locale)} value={actor} onChange={(e) => setActor(e.target.value)} />
        <input className="exp-input" placeholder={tExplorer('explorer.tx.filterAction', locale)} value={action} onChange={(e) => setAction(e.target.value)} />
        <input className="exp-input" placeholder={tExplorer('explorer.tx.filterBlock', locale)} value={block} onChange={(e) => setBlock(e.target.value)} />
        <select className="exp-select" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">{tExplorer('explorer.tx.allStatuses', locale)}</option>
          <option value="finalized">finalized</option>
          <option value="pending">pending</option>
          <option value="failed">failed</option>
        </select>
      </section>

      {filtered.length === 0 && !active ? (
        <div className="exp-card exp-card-pad">
          <p className="exp-text-muted" style={{ margin: 0 }}>{tExplorer('explorer.empty', locale)}</p>
        </div>
      ) : (
        <section className="exp-grid-12">
          <div className="exp-col-7">
            <div className="exp-table-wrap">
              <table className="exp-table">
                <thead>
                  <tr>
                    <th scope="col">{tExplorer('explorer.col.hash', locale)}</th>
                    <th scope="col">{tExplorer('explorer.col.action', locale)}</th>
                    <th scope="col">{tExplorer('explorer.col.class', locale)}</th>
                    <th scope="col">{tExplorer('explorer.col.block', locale)}</th>
                    <th scope="col" style={{ textAlign: 'right' }}>{tExplorer('explorer.col.status', locale)}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((t) => {
                    const isSelected = active != null && String(t.hash) === String(active.hash);
                    const st = String(t.status ?? '');
                    return (
                      <tr key={String(t.hash)} className={`clickable${isSelected ? ' selected' : ''}`} onClick={() => onSelectTx?.(t)}>
                        <td><span className="mono exp-text-primary" style={{ fontSize: 13 }}>{String(t.hash ?? '').slice(0, 14)}…</span></td>
                        <td>{String(t.action ?? '—')}</td>
                        <td><span className="exp-pill exp-pill-primary">{String(t.class ?? 'routine')}</span></td>
                        <td className="mono tabular-nums" style={{ fontSize: 12 }}>{t.block != null ? `#${String(t.block)}` : '—'}</td>
                        <td style={{ textAlign: 'right', fontSize: 12, fontWeight: 600 }} className={st.toLowerCase() === 'failed' ? 'exp-text-error' : 'exp-text-primary'}>
                          {st || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {active && (
            <div className="exp-col-5">
              <article className="exp-card exp-card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <header style={{ paddingBottom: 12, borderBottom: '1px solid var(--c-outline-variant)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <h2 className="exp-h3">{tExplorer('explorer.nav.transactions', locale)}</h2>
                    <Link href={`/transactions/${encodeURIComponent(String(active.hash))}`} className="exp-pill exp-pill-primary" style={{ textDecoration: 'none' }}>
                      {String(active.status ?? '—')}
                    </Link>
                  </div>
                  <p className="mono exp-text-muted" style={{ fontSize: 12, margin: '6px 0 0', wordBreak: 'break-all' }}>{String(active.hash ?? '')}</p>
                </header>

                <div className="exp-grid-2">
                  <div className="exp-tile">
                    <span className="exp-tile-label">{tExplorer('explorer.col.actor', locale)}</span>
                    <span className="exp-tile-val">{String(active.actor ?? '—')}</span>
                  </div>
                  <div className="exp-tile">
                    <span className="exp-tile-label">{tExplorer('explorer.col.action', locale)}</span>
                    <span className="exp-tile-val">{String(active.action ?? '—')}</span>
                  </div>
                  <div className="exp-tile">
                    <span className="exp-tile-label">{tExplorer('explorer.col.class', locale)}</span>
                    <span className="exp-tile-val">{String(active.class ?? 'routine')}</span>
                  </div>
                  <div className="exp-tile">
                    <span className="exp-tile-label">{tExplorer('explorer.col.domain', locale)}</span>
                    <span className="exp-tile-val">{String(active.domain ?? 'default')}</span>
                  </div>
                </div>

                <div>
                  <span className="exp-tile-label">{tExplorer('explorer.tx.inclusionProof', locale)}</span>
                  <pre className="exp-pre" style={{ marginTop: 6 }}>{JSON.stringify(active.inclusionProof ?? {}, null, 2)}</pre>
                </div>

                <div>
                  <span className="exp-tile-label">{tExplorer('explorer.tx.linkedEvents', locale)}</span>
                  <pre className="exp-pre" style={{ marginTop: 6 }}>{JSON.stringify(active.linkedEvents ?? [], null, 2)}</pre>
                </div>
              </article>
            </div>
          )}
        </section>
      )}

      {bridgeMessages.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <h2 className="exp-h3">{tExplorer('explorer.bridge.title', locale)}</h2>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--c-on-surface-variant)', cursor: 'pointer' }}>
              <input type="checkbox" role="switch" aria-checked={showPrivate} checked={showPrivate} onChange={(e) => setShowPrivate(e.target.checked)} />
              {tExplorer('explorer.bridge.showPrivateSwitch', locale)}
            </label>
          </div>
          <div className="exp-table-wrap">
            <table className="exp-table">
              <thead>
                <tr>
                  <th scope="col">{tExplorer('explorer.bridge.endpoints', locale)}</th>
                  <th scope="col">{tExplorer('explorer.col.commitment', locale)}</th>
                  <th scope="col">{tExplorer('explorer.bridge.parties', locale)}</th>
                  <th scope="col">{tExplorer('explorer.bridge.nonceAnchor', locale)}</th>
                  <th scope="col" style={{ textAlign: 'right' }}>{tExplorer('explorer.bridge.published', locale)}</th>
                </tr>
              </thead>
              <tbody>
                {bridgeMessages
                  .filter((bm) => showPrivate || Boolean(bm.published))
                  .map((bm) => (
                    <tr key={String(bm.id)}>
                      <td style={{ fontSize: 13 }}>{String(bm.sourceEndpoint ?? '—')} → {String(bm.targetEndpoint ?? '—')}</td>
                      <td className="mono" style={{ fontSize: 12 }}>{String(bm.commitment ?? '').slice(0, 18)}</td>
                      <td className="mono" style={{ fontSize: 12 }}>{String(bm.sender ?? '—')} → {String(bm.recipient ?? '—')}</td>
                      <td className="mono tabular-nums" style={{ fontSize: 12 }}>{String(bm.nonce ?? '—')} / {String(bm.anchor ?? '—')}</td>
                      <td style={{ textAlign: 'right' }}>
                        <span className={bm.published ? 'exp-pill exp-pill-primary' : 'exp-pill exp-pill-gold'}>
                          {bm.published ? tExplorer('explorer.bridge.yes', locale) : tExplorer('explorer.bridge.private', locale)}
                        </span>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
