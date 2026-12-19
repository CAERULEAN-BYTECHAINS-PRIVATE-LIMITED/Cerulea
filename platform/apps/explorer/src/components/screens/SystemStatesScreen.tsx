'use client';

import React from 'react';
import Link from 'next/link';
import { tExplorer, type ExplorerLocale } from '../../lib/i18n';

interface SystemStatesScreenProps {
  mode?: 'both' | 'not-found' | 'error';
  errorMessage?: string;
  errorFix?: string;
  locale?: ExplorerLocale;
  onReturnOverview?: () => void;
  onRetry?: () => void;
}

export default function SystemStatesScreen({
  mode = 'both',
  errorMessage,
  errorFix,
  locale = 'en',
  onReturnOverview,
  onRetry,
}: SystemStatesScreenProps) {
  const showNotFound = mode === 'both' || mode === 'not-found';
  const showError = mode === 'both' || mode === 'error';

  return (
    <section className={mode === 'both' ? 'exp-grid-2' : ''}>
      {showNotFound && (
        <article className="exp-card exp-card-pad" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 24, maxWidth: mode === 'both' ? undefined : 640 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ width: 48, height: 48, borderRadius: 12, background: 'var(--c-surface-container)', color: 'var(--c-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }} aria-hidden="true">
              <span className="material-symbols-outlined" style={{ fontSize: 24 }}>search_off</span>
            </div>
            <div>
              <span className="mono exp-text-muted" style={{ fontSize: 12 }}>error.not_found.entity · HTTP 404</span>
              <h2 className="exp-h2" style={{ marginTop: 4 }}>{tExplorer('explorer.notFound.title', locale)}</h2>
              <p className="exp-sub" style={{ marginTop: 6 }}>{tExplorer('explorer.notFound.body', locale)}</p>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 16, borderTop: '1px solid var(--c-outline-variant)' }}>
            {onReturnOverview ? (
              <button type="button" className="exp-btn-primary" onClick={onReturnOverview}>{tExplorer('explorer.notFound.action', locale)}</button>
            ) : (
              <Link href="/" className="exp-btn-primary">{tExplorer('explorer.notFound.action', locale)}</Link>
            )}
          </div>
        </article>
      )}

      {showError && (
        <article className="exp-card exp-card-pad" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 24, maxWidth: mode === 'both' ? undefined : 640 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ width: 48, height: 48, borderRadius: 12, background: 'var(--c-error-container)', color: 'var(--c-on-error-container)', display: 'flex', alignItems: 'center', justifyContent: 'center' }} aria-hidden="true">
              <span className="material-symbols-outlined" style={{ fontSize: 24 }}>cloud_off</span>
            </div>
            <div>
              <span className="mono exp-text-error" style={{ fontSize: 12 }}>error.chain.stream_unavailable</span>
              <h2 className="exp-h2" style={{ marginTop: 4 }}>{errorMessage || tExplorer('explorer.error.title', locale)}</h2>
              <p className="exp-sub" style={{ marginTop: 6 }}>{errorFix || tExplorer('explorer.error.fix', locale)}</p>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 16, borderTop: '1px solid var(--c-outline-variant)' }}>
            <button type="button" className="exp-btn-primary" onClick={onRetry}>
              <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">refresh</span>
              {tExplorer('explorer.error.retry', locale)}
            </button>
          </div>
        </article>
      )}
    </section>
  );
}
