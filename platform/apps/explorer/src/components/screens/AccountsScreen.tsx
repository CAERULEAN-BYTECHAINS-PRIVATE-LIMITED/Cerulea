'use client';

import React from 'react';
import { tExplorer, type ExplorerLocale } from '../../lib/i18n';

interface AccountsScreenProps {
  address: string;
  roles: string[];
  transactions: Array<Record<string, unknown>>;
  locale?: ExplorerLocale;
}

export default function AccountsScreen({
  address,
  roles,
  transactions,
  locale = 'en',
}: AccountsScreenProps) {
  return (
    <>
      <section className="exp-card exp-card-pad" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        <div>
          <span className="exp-tile-label">{tExplorer('explorer.col.account', locale)}</span>
          <h1 className="exp-h1" style={{ marginTop: 4 }}>{address || '—'}</h1>
          <p className="exp-sub" style={{ fontSize: 12 }}>{tExplorer('explorer.col.roles', locale)}</p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          {roles.length === 0 ? (
            <span className="exp-pill exp-pill-primary">—</span>
          ) : (
            roles.map((r, i) => (
              <span key={r} className={i % 2 === 0 ? 'exp-pill exp-pill-primary' : 'exp-pill exp-pill-gold'}>
                {r}
              </span>
            ))
          )}
        </div>
      </section>

      <section className="exp-grid-12">
        <div className="exp-col-4">
          <h2 className="exp-h3">{tExplorer('explorer.col.roles', locale)}</h2>
          {roles.length === 0 ? (
            <div className="exp-card exp-card-pad-sm">
              <p className="exp-text-muted" style={{ margin: 0, fontSize: 13 }}>{tExplorer('explorer.empty', locale)}</p>
            </div>
          ) : (
            roles.map((role) => (
              <article key={role} className="exp-card exp-card-pad-sm">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 15, fontWeight: 600 }}>{role}</span>
                  <span className="exp-pill exp-pill-primary">{role}</span>
                </div>
              </article>
            ))
          )}
        </div>

        <div className="exp-col-8">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <h2 className="exp-h3">{tExplorer('explorer.nav.transactions', locale)}</h2>
            <span className="mono exp-text-muted tabular-nums" style={{ fontSize: 12 }}>{transactions.length}</span>
          </div>
          <div className="exp-table-wrap">
            {transactions.length === 0 ? (
              <p className="exp-text-muted" style={{ padding: 16, margin: 0, fontSize: 13 }}>{tExplorer('explorer.empty', locale)}</p>
            ) : (
              <table className="exp-table">
                <thead>
                  <tr>
                    <th scope="col">{tExplorer('explorer.col.hash', locale)}</th>
                    <th scope="col">{tExplorer('explorer.col.action', locale)}</th>
                    <th scope="col">{tExplorer('explorer.col.timestamp', locale)}</th>
                    <th scope="col" style={{ textAlign: 'right' }}>{tExplorer('explorer.col.status', locale)}</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((t) => (
                    <tr key={String(t.hash)}>
                      <td><span className="mono exp-text-primary" style={{ fontSize: 13 }}>{String(t.hash ?? '').slice(0, 16)}…</span></td>
                      <td>{String(t.action ?? '—')}</td>
                      <td><span className="mono exp-text-muted tabular-nums" style={{ fontSize: 12 }}>{String(t.timestamp ?? '—')}</span></td>
                      <td style={{ textAlign: 'right', fontSize: 12, fontWeight: 600 }} className="exp-text-primary">{String(t.status ?? '—')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
