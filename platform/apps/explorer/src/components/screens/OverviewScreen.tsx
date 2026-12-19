'use client';

import React from 'react';
import { tExplorer, type ExplorerLocale } from '../../lib/i18n';
import type { ExplorerSection } from '../../lib/verify';

export interface OverviewStats {
  blockHeight?: number;
  finalityMs?: number;
  validators?: number;
  totalTransactions?: number;
  rateTps?: number;
}

interface OverviewScreenProps {
  stats: OverviewStats;
  recentBlocks: Array<Record<string, unknown>>;
  recentTransactions: Array<Record<string, unknown>>;
  deployments: Array<Record<string, unknown>>;
  connected: boolean;
  liveBanner: string | null;
  locale?: ExplorerLocale;
  onNavigate: (section: ExplorerSection) => void;
  onSelectBlock: (block: Record<string, unknown>) => void;
  onSelectTx: (tx: Record<string, unknown>) => void;
  onRefresh: () => void;
}

export default function OverviewScreen({
  stats,
  recentBlocks,
  recentTransactions,
  deployments,
  connected,
  liveBanner,
  locale = 'en',
  onNavigate,
  onSelectBlock,
  onSelectTx,
  onRefresh,
}: OverviewScreenProps) {
  return (
    <>
      <section aria-labelledby="overview-heading" className="exp-page-head">
        <div>
          <h1 id="overview-heading" className="exp-h1">{tExplorer('explorer.nav.overview', locale)}</h1>
          <p className="exp-sub">
            {connected ? tExplorer('explorer.connected', locale) : tExplorer('explorer.waiting', locale)}
          </p>
        </div>
        <div className="exp-card" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px', borderRadius: 6, background: 'var(--c-surface-low)' }}>
          <span className="exp-dot" role="status" aria-label={connected ? 'connected' : 'waiting'} style={{ background: connected ? 'var(--c-success)' : 'var(--c-secondary)' }} />
          <span style={{ fontSize: 12, fontWeight: 600 }}>
            {connected ? tExplorer('explorer.connected', locale) : tExplorer('explorer.waiting', locale)}
          </span>
        </div>
      </section>

      <section aria-label="Chain telemetry metrics" className="exp-stat-grid">
        <article className="exp-card exp-card-pad-sm" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <h2 className="exp-tile-label">{tExplorer('explorer.stats.latestBlock', locale)}</h2>
            <span className="material-symbols-outlined exp-text-primary" style={{ fontSize: 18 }} aria-hidden="true">deployed_code</span>
          </div>
          <p className="exp-h2 tabular-nums" style={{ margin: 0 }}>
            {typeof stats.blockHeight === 'number' ? `#${stats.blockHeight.toLocaleString()}` : '—'}
          </p>
        </article>

        <article className="exp-card exp-card-pad-sm" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <h2 className="exp-tile-label">{tExplorer('explorer.stats.blockInterval', locale)}</h2>
            <span className="material-symbols-outlined exp-text-gold" style={{ fontSize: 18 }} aria-hidden="true">timer</span>
          </div>
          <p className="exp-h2 tabular-nums" style={{ margin: 0 }}>
            {typeof stats.finalityMs === 'number' ? `${(stats.finalityMs / 1000).toFixed(2)} s` : '—'}
          </p>
        </article>

        <article className="exp-card exp-card-pad-sm" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <h2 className="exp-tile-label">{tExplorer('explorer.stats.totalTx', locale)}</h2>
            <span className="material-symbols-outlined exp-text-gold" style={{ fontSize: 18 }} aria-hidden="true">receipt_long</span>
          </div>
          <p className="exp-h2 tabular-nums" style={{ margin: 0 }}>
            {typeof stats.totalTransactions === 'number' ? stats.totalTransactions.toLocaleString() : '—'}
          </p>
        </article>

        <article className="exp-card exp-card-pad-sm" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <h2 className="exp-tile-label">{tExplorer('explorer.stats.validators', locale)}</h2>
            <span className="material-symbols-outlined exp-text-primary" style={{ fontSize: 18 }} aria-hidden="true">verified_user</span>
          </div>
          <p className="exp-h2 tabular-nums" style={{ margin: 0 }}>
            {typeof stats.validators === 'number' ? stats.validators.toLocaleString() : '—'}
          </p>
        </article>

        <article className="exp-card exp-card-pad-sm" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <h2 className="exp-tile-label">{tExplorer('explorer.stats.rate', locale)}</h2>
            <span className="material-symbols-outlined exp-text-gold" style={{ fontSize: 18 }} aria-hidden="true">speed</span>
          </div>
          <p className="exp-h2 tabular-nums" style={{ margin: 0 }}>
            {typeof stats.rateTps === 'number' ? `${stats.rateTps} tx/s` : '—'}
          </p>
        </article>
      </section>

      {liveBanner && (
        <div className="exp-banner">
          <span>{liveBanner}</span>
          <button type="button" className="exp-btn-sm" onClick={onRefresh}>
            <span className="material-symbols-outlined" style={{ fontSize: 14 }} aria-hidden="true">refresh</span>
            {tExplorer('explorer.error.retry', locale)}
          </button>
        </div>
      )}

      <section aria-label="Live chain streams" className="exp-grid-12">
        <div className="exp-col-6">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <h2 className="exp-h3">{tExplorer('explorer.nav.blocks', locale)}</h2>
            <button type="button" className="exp-link" onClick={() => onNavigate('blocks')}>
              {tExplorer('explorer.overview.viewAll', locale)} <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">arrow_forward</span>
            </button>
          </div>
          <div className="exp-table-wrap">
            {recentBlocks.length === 0 ? (
              <p className="exp-text-muted" style={{ padding: 16, margin: 0, fontSize: 13 }}>{tExplorer('explorer.empty', locale)}</p>
            ) : (
              <table className="exp-table">
                <thead>
                  <tr>
                    <th scope="col">{tExplorer('explorer.col.height', locale)}</th>
                    <th scope="col">{tExplorer('explorer.col.author', locale)}</th>
                    <th scope="col" style={{ textAlign: 'right' }}>{tExplorer('explorer.col.txCount', locale)}</th>
                    <th scope="col" style={{ textAlign: 'right' }}>{tExplorer('explorer.col.timestamp', locale)}</th>
                  </tr>
                </thead>
                <tbody>
                  {recentBlocks.slice(0, 8).map((b) => (
                    <tr key={String(b.height)} className="clickable" onClick={() => onSelectBlock(b)}>
                      <td><span className="mono exp-text-primary tabular-nums" style={{ fontSize: 13, fontWeight: 500 }}>#{String(b.height)}</span></td>
                      <td><span className="mono" style={{ fontSize: 12 }}>{b.author ? String(b.author) : '—'}</span></td>
                      <td style={{ textAlign: 'right' }} className="tabular-nums">{String(b.txCount ?? 0)}</td>
                      <td style={{ textAlign: 'right', fontSize: 12 }} className="exp-text-muted tabular-nums">{String(b.timestamp ?? '—')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="exp-col-6">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <h2 className="exp-h3">{tExplorer('explorer.nav.transactions', locale)}</h2>
            <button type="button" className="exp-link" onClick={() => onNavigate('transactions')}>
              {tExplorer('explorer.overview.viewAll', locale)} <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">arrow_forward</span>
            </button>
          </div>
          <div className="exp-table-wrap">
            {recentTransactions.length === 0 ? (
              <p className="exp-text-muted" style={{ padding: 16, margin: 0, fontSize: 13 }}>{tExplorer('explorer.empty', locale)}</p>
            ) : (
              <table className="exp-table">
                <thead>
                  <tr>
                    <th scope="col">{tExplorer('explorer.col.hash', locale)}</th>
                    <th scope="col">{tExplorer('explorer.col.action', locale)}</th>
                    <th scope="col" style={{ textAlign: 'right' }}>{tExplorer('explorer.col.status', locale)}</th>
                  </tr>
                </thead>
                <tbody>
                  {recentTransactions.slice(0, 8).map((t) => {
                    const st = String(t.status ?? '');
                    return (
                      <tr key={String(t.hash)} className="clickable" onClick={() => onSelectTx(t)}>
                        <td><span className="mono exp-text-primary" style={{ fontSize: 13, fontWeight: 500 }}>{String(t.hash ?? '').slice(0, 14)}…</span></td>
                        <td style={{ fontSize: 12 }}>{String(t.action ?? '—')}</td>
                        <td style={{ textAlign: 'right', fontSize: 12, fontWeight: 600 }} className={st.toLowerCase() === 'failed' ? 'exp-text-error' : 'exp-text-primary'}>
                          {st || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

      </section>

      <section className="exp-grid-3">
        <button type="button" className="exp-card-link" onClick={() => onNavigate('validators')}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <h3 style={{ fontSize: 16, fontWeight: 600 }}>{tExplorer('explorer.nav.validators', locale)}</h3>
            <span className="material-symbols-outlined exp-text-primary" style={{ fontSize: 18 }} aria-hidden="true">verified_user</span>
          </div>
          <p className="exp-text-muted" style={{ fontSize: 12, margin: 0 }}>
            {typeof stats.validators === 'number' ? `${stats.validators} active` : tExplorer('explorer.overview.viewAll', locale)}
          </p>
        </button>

        <button type="button" className="exp-card-link" onClick={() => onNavigate('verify')}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <h3 style={{ fontSize: 16, fontWeight: 600 }}>{tExplorer('explorer.verify.title', locale)}</h3>
            <span className="material-symbols-outlined exp-text-primary" style={{ fontSize: 18 }} aria-hidden="true">verified</span>
          </div>
          <p className="exp-text-muted" style={{ fontSize: 12, margin: 0 }}>{tExplorer('explorer.verify.subtitle', locale)}</p>
        </button>

        <button type="button" className="exp-card-link" onClick={() => onNavigate('records')}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <h3 style={{ fontSize: 16, fontWeight: 600 }}>{tExplorer('explorer.nav.records', locale)}</h3>
            <span className="material-symbols-outlined exp-text-gold" style={{ fontSize: 18 }} aria-hidden="true">folder_data</span>
          </div>
          <p className="exp-text-muted" style={{ fontSize: 12, margin: 0 }}>{tExplorer('explorer.records.encrypted', locale)}</p>
        </button>
      </section>

      <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 className="exp-h3">{tExplorer('explorer.overview.deployments', locale)}</h2>
        <div className="exp-table-wrap">
          {deployments.length === 0 ? (
            <p className="exp-text-muted" style={{ padding: 16, margin: 0, fontSize: 13 }}>{tExplorer('explorer.empty', locale)}</p>
          ) : (
            <table className="exp-table">
              <thead>
                <tr>
                  <th scope="col">{tExplorer('explorer.col.deployment', locale)}</th>
                  <th scope="col">{tExplorer('explorer.col.status', locale)}</th>
                  <th scope="col">{tExplorer('explorer.col.target', locale)}</th>
                  <th scope="col">{tExplorer('explorer.col.blueprintHash', locale)}</th>
                  <th scope="col">{tExplorer('explorer.col.updated', locale)}</th>
                </tr>
              </thead>
              <tbody>
                {deployments.map((d) => (
                  <tr key={String(d.id)}>
                    <td>{String(d.id ?? '—')}</td>
                    <td>{String(d.status ?? '—')}</td>
                    <td>{String(d.target ?? '—')}</td>
                    <td className="mono" style={{ fontSize: 12 }}>{String(d.blueprintHash ?? '').slice(0, 18)}</td>
                    <td className="exp-text-muted" style={{ fontSize: 12 }}>{String(d.updatedAt ?? '—')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </>
  );
}
