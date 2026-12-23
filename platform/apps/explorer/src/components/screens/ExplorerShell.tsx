'use client';

import React from 'react';
import { tExplorer, type ExplorerLocale } from '../../lib/i18n';
import { classifySearchQuery, EXPLORER_NAV, type ExplorerSection } from '../../lib/verify';
import type { CeruleaThemeMode } from '../../../../../packages/ui-tokens/src/index';

export interface ExplorerChainOption {
  id: string;
  label: string;
  kind: 'public' | 'private';
}

interface ExplorerShellProps {
  section: ExplorerSection;
  onSelectSection: (section: ExplorerSection) => void;
  query: string;
  onQueryChange: (value: string) => void;
  onSearchSubmit: (e: React.FormEvent) => void;
  themeMode: CeruleaThemeMode;
  onToggleTheme: () => void;
  locale?: ExplorerLocale;
  brandTitle?: string;
  networkLabel?: string;
  connected?: boolean;
  domain?: string;
  chains?: ExplorerChainOption[];
  selectedChain?: string;
  onSelectChain?: (chainId: string) => void;
  children: React.ReactNode;
}

export default function ExplorerShell({
  section,
  onSelectSection,
  query,
  onQueryChange,
  onSearchSubmit,
  themeMode,
  onToggleTheme,
  locale = 'en',
  brandTitle,
  networkLabel,
  connected = false,
  domain,
  chains = [],
  selectedChain = 'public',
  onSelectChain,
  children,
}: ExplorerShellProps) {
  const title = brandTitle || tExplorer('explorer.title', locale);
  const classified = query.trim() ? classifySearchQuery(query) : null;

  return (
    <div className="exp-shell">
      <header className="exp-header">
        <div className="exp-container">
          <div className="exp-header-top">
            <div className="exp-brand">
              <div className="exp-brand-mark" aria-hidden="true">
                <span className="material-symbols-outlined" style={{ fontSize: 20 }}>hub</span>
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="exp-brand-title">{title}</span>
                  <span className="exp-pill exp-pill-primary" role="status">
                    <span
                      className="exp-dot"
                      aria-hidden="true"
                      style={{ background: connected ? 'var(--c-success)' : 'var(--c-secondary)' }}
                    />
                    <span>{networkLabel || (connected ? 'live' : 'offline')}</span>
                  </span>
                </div>
                <span className="exp-brand-domain">
                  {domain || (connected ? tExplorer('explorer.connected', locale) : tExplorer('explorer.waiting', locale))}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <div className="exp-search-wrap">
                <form role="search" className="exp-search-form" onSubmit={onSearchSubmit}>
                  <span className="material-symbols-outlined exp-text-muted" style={{ fontSize: 18, marginRight: 8 }} aria-hidden="true">
                    search
                  </span>
                  <input
                    type="search"
                    className="exp-search-input"
                    value={query}
                    onChange={(e) => onQueryChange(e.target.value)}
                    aria-label={tExplorer('explorer.search.placeholder', locale)}
                    placeholder={tExplorer('explorer.search.placeholder', locale)}
                    autoComplete="off"
                  />
                  <button type="submit" className="exp-search-btn" aria-label={tExplorer('explorer.search.button', locale)}>
                    {tExplorer('explorer.search.button', locale)}
                  </button>
                </form>

                {classified && (
                  <ul role="listbox" aria-label={tExplorer('explorer.search.classified', locale)} className="exp-search-drop">
                    <li role="option" aria-selected="true" onClick={(e) => onSearchSubmit(e as unknown as React.FormEvent)}>
                      <span className="mono" style={{ fontSize: 13 }}>{query.trim()}</span>
                      <span className="exp-text-primary" style={{ fontSize: 12, fontWeight: 600 }}>{classified.kind}</span>
                    </li>
                  </ul>
                )}
              </div>

              {chains.length > 1 && onSelectChain ? (
                <select
                  aria-label="Select blockchain network"
                  className="exp-theme-btn"
                  value={selectedChain}
                  onChange={(e) => onSelectChain(e.target.value)}
                >
                  {chains.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              ) : null}

              <button type="button" className="exp-theme-btn" onClick={onToggleTheme}>
                {tExplorer('explorer.theme.toggle', locale)} ({themeMode})
              </button>
            </div>
          </div>

          <nav aria-label={title} className="exp-nav">
            {EXPLORER_NAV.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-current={section === item.id ? 'page' : undefined}
                className={`exp-nav-link${section === item.id ? ' active' : ''}`}
                onClick={() => onSelectSection(item.id)}
              >
                {tExplorer(item.labelKey, locale)}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="exp-main">{children}</main>

      <footer className="exp-footer">
        <div className="exp-footer-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <span>{title}</span>
            {domain && <span className="mono">{domain}</span>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
            <button type="button" className="exp-link" onClick={() => onSelectSection('verify')}>
              {tExplorer('explorer.nav.verify', locale)}
            </button>
            <button type="button" className="exp-link exp-text-muted" onClick={() => onSelectSection('governance')}>
              {tExplorer('explorer.nav.governance', locale)}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
