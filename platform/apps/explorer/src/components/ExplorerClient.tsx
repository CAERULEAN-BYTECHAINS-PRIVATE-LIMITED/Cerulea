'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CERULEA_THEMES, type CeruleaThemeMode } from '../../../../packages/ui-tokens/src/index';
import { tExplorer, type ExplorerLocale } from '../lib/i18n';
import {
  EXPLORER_NAV,
  classifySearchQuery,
  verifyContractSourceInBrowser,
  verifyInclusionProofInBrowser,
  type ExplorerSection,
} from '../lib/verify';

export interface ExplorerHostTheme {
  brandName?: string;
  logoUrl?: string;
  accentColor?: string;
  goldColor?: string;
  mode?: CeruleaThemeMode;
  domain?: string;
}

export interface ExplorerStats {
  blockHeight?: number;
  finalityMs?: number;
  validators?: number;
  totalTransactions?: number;
  rateTps?: number;
}

interface ExplorerClientProps {
  apisUrl: string;
  initialSection: ExplorerSection;
  initialQuery: string;
  initialHealth: { ok: boolean; mode?: string } | null;
  initialHostTheme?: ExplorerHostTheme | null;
  initialStats?: ExplorerStats | null;
}

export default function ExplorerClient({
  apisUrl,
  initialSection,
  initialQuery,
  initialHealth,
  initialHostTheme,
  initialStats,
}: ExplorerClientProps) {
  const [section, setSection] = useState<ExplorerSection>(initialSection);
  const [query, setQuery] = useState(initialQuery);
  const [locale] = useState<ExplorerLocale>('en');
  const [themeMode, setThemeMode] = useState<CeruleaThemeMode>(initialHostTheme?.mode ?? 'light');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ message: string; fix: string } | null>(null);
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [stats, setStats] = useState<ExplorerStats>(initialStats ?? { blockHeight: 0, finalityMs: 1500, validators: 3 });
  const [liveBanner, setLiveBanner] = useState<string | null>(null);

  // Detail & filter states
  const [selectedBlock, setSelectedBlock] = useState<Record<string, unknown> | null>(null);
  const [selectedTx, setSelectedTx] = useState<Record<string, unknown> | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<Record<string, unknown> | null>(null);
  const [selectedValidator, setSelectedValidator] = useState<Record<string, unknown> | null>(null);
  const [selectedProposal, setSelectedProposal] = useState<Record<string, unknown> | null>(null);
  const [selectedContract, setSelectedContract] = useState<Record<string, unknown> | null>(null);

  const [txFilterActor, setTxFilterActor] = useState('');
  const [txFilterAction, setTxFilterAction] = useState('');
  const [txFilterBlock, setTxFilterBlock] = useState('');
  const [txFilterStatus, setTxFilterStatus] = useState('');
  const [txFromBlock, setTxFromBlock] = useState<number>(0);
  const [selectedCollection, setSelectedCollection] = useState('');
  const [showPrivateBridgeMessages, setShowPrivateBridgeMessages] = useState(true);

  // In-browser inclusion proof & contract source verifier state (EXP-010)
  const [proofRecordJson, setProofRecordJson] = useState('');
  const [proofChainRoot, setProofChainRoot] = useState('');
  const [proofSiblings, setProofSiblings] = useState('');
  const [proofResult, setProofResult] = useState<{ valid: boolean; reason: string } | null>(null);

  const [contractHash, setContractHash] = useState('');
  const [contractSourceJson, setContractSourceJson] = useState('');
  const [contractVerifyResult, setContractVerifyResult] = useState<{ valid: boolean; reason: string } | null>(null);

  const tokens = CERULEA_THEMES[themeMode];
  const accentColor = initialHostTheme?.accentColor || tokens.accent;
  const brandTitle = initialHostTheme?.brandName || tExplorer('explorer.title', locale);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  const loadSectionData = useCallback(async (silent = false) => {
    if (section === 'verify') {
      setLoading(false);
      setError(null);
      setData(null);
      return;
    }

    if (!silent) {
      setLoading(true);
      setError(null);
      setSelectedBlock(null);
      setSelectedTx(null);
      setSelectedRecord(null);
      setSelectedValidator(null);
      setSelectedProposal(null);
      setSelectedContract(null);
    }

    try {
      const params = new URLSearchParams();
      if (query) params.set('q', query);
      if (section === 'transactions' && txFromBlock > 0) params.set('fromBlock', String(txFromBlock));
      if (section === 'records' && selectedCollection) params.set('collection', selectedCollection);

      const endpoint =
        section === 'overview'
          ? '/api/explorer/overview'
          : section === 'accounts' && query.trim()
            ? `/api/explorer/accounts/${encodeURIComponent(query.trim())}`
            : section === 'accounts'
              ? '/api/explorer/accounts/relayer'
              : `/api/explorer/${section}`;
      const qs = params.toString();
      const [res, overviewBlocksRes, overviewTxsRes] = await Promise.all([
        fetch(`${apisUrl}${endpoint}${qs ? `?${qs}` : ''}`, { cache: 'no-store' }),
        section === 'overview'
          ? fetch(`${apisUrl}/api/explorer/blocks`, { cache: 'no-store' }).catch(() => null)
          : Promise.resolve(null),
        section === 'overview'
          ? fetch(`${apisUrl}/api/explorer/transactions?limit=8`, { cache: 'no-store' }).catch(() => null)
          : Promise.resolve(null),
      ]);
      if (res.status === 401 || res.status === 404) {
        setData({ items: [], status: res.status });
        return;
      }
      if (!res.ok) {
        throw new Error(`Cerulea APIs returned status ${res.status}.`);
      }
      const json = (await res.json()) as Record<string, unknown>;
      if (section === 'overview' && overviewBlocksRes && overviewBlocksRes.ok) {
        const blocksJson = (await overviewBlocksRes.json()) as { blocks?: unknown[] };
        json.recentBlocks = blocksJson.blocks ?? [];
      }
      if (section === 'overview' && overviewTxsRes && overviewTxsRes.ok) {
        const txsJson = (await overviewTxsRes.json()) as { transactions?: unknown[] };
        json.recentTransactions = txsJson.transactions ?? [];
      }
      setData(json);
    } catch {
      if (!silent) {
        setError({
          message: tExplorer('explorer.error.title', locale),
          fix: tExplorer('explorer.error.fix', locale),
        });
        setData(null);
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [apisUrl, section, query, txFromBlock, selectedCollection, locale]);

  useEffect(() => {
    void loadSectionData();
  }, [loadSectionData]);

  // Live SSE updates from Cerulea APIs stream (EXP-004)
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    let es: EventSource | null = null;
    try {
      es = new EventSource(`${apisUrl}/api/explorer/stream`);
      es.addEventListener('ready', (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent).data) as {
            latestBlock?: number;
            totalTransactions?: number;
            validators?: number;
            finalityMs?: number;
            rateTps?: number;
          };
          setStats((prev) => ({
            ...prev,
            ...(typeof parsed.latestBlock === 'number' ? { blockHeight: parsed.latestBlock } : {}),
            ...(typeof parsed.totalTransactions === 'number' ? { totalTransactions: parsed.totalTransactions } : {}),
            ...(typeof parsed.validators === 'number' ? { validators: parsed.validators } : {}),
            ...(typeof parsed.finalityMs === 'number' ? { finalityMs: parsed.finalityMs } : {}),
            ...(typeof parsed.rateTps === 'number' ? { rateTps: parsed.rateTps } : {}),
          }));
        } catch { /* ignore parse errors */ }
      });
      es.addEventListener('block', (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent).data) as {
            latestBlock?: number;
            totalTransactions?: number;
            validators?: number;
            finalityMs?: number;
            rateTps?: number;
          };
          setStats((prev) => ({
            ...prev,
            ...(typeof parsed.latestBlock === 'number' ? { blockHeight: parsed.latestBlock } : {}),
            ...(typeof parsed.totalTransactions === 'number' ? { totalTransactions: parsed.totalTransactions } : {}),
            ...(typeof parsed.validators === 'number' ? { validators: parsed.validators } : {}),
            ...(typeof parsed.finalityMs === 'number' ? { finalityMs: parsed.finalityMs } : {}),
            ...(typeof parsed.rateTps === 'number' ? { rateTps: parsed.rateTps } : {}),
          }));
        } catch { /* ignore parse errors */ }
        setLiveBanner(tExplorer('explorer.banner.liveUpdate', locale));
        if (section === 'overview' || section === 'blocks' || section === 'transactions') {
          void loadSectionData(true);
        }
      });
    } catch { /* ignore SSE connection failure in offline/test env */ }
    return () => {
      es?.close();
    };
  }, [apisUrl, locale, section, loadSectionData]);

  // Periodic interval stats refresh alongside SSE stream (EXP-004)
  useEffect(() => {
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(`${apisUrl}/api/explorer/stats`, { cache: 'no-store' });
        if (res.ok) {
          const parsed = (await res.json()) as ExplorerStats;
          setStats((prev) => ({ ...prev, ...parsed }));
        }
      } catch { /* ignore interval refresh error when node offline */ }
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [apisUrl]);

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (trimmed) {
      const classified = classifySearchQuery(trimmed);
      if (/^0x[0-9a-fA-F]{64}$/.test(trimmed)) {
        try {
          const blkRes = await fetch(`${apisUrl}/api/explorer/blocks/${encodeURIComponent(trimmed)}`, { cache: 'no-store' });
          if (blkRes.ok) {
            const blkJson = (await blkRes.json()) as { found?: boolean; block?: Record<string, unknown> } & Record<string, unknown>;
            if (blkJson.found !== false && (typeof blkJson.height === 'number' || typeof blkJson.block?.height === 'number')) {
              setSection('blocks');
              setSelectedBlock((blkJson.block as Record<string, unknown>) ?? blkJson);
              return;
            }
          }
        } catch { /* fallback to classified section */ }
      }
      setSection(classified.targetSection);
    } else {
      void loadSectionData();
    }
  };

  const handleVerifyProofInBrowser = async () => {
    const siblings = proofSiblings.split(',').map((s) => s.trim()).filter(Boolean);
    const res = await verifyInclusionProofInBrowser(proofRecordJson, proofChainRoot, siblings);
    setProofResult({ valid: res.valid, reason: res.reason });
  };

  const handleVerifyContractSource = async () => {
    const res = await verifyContractSourceInBrowser(contractSourceJson, contractHash);
    setContractVerifyResult({ valid: res.valid, reason: res.reason });
  };

  const classification = query.trim() ? classifySearchQuery(query) : null;

  const tableStyle: React.CSSProperties = { width: '100%', borderCollapse: 'collapse', fontSize: 14, textAlign: 'left' };
  const thStyle: React.CSSProperties = { padding: '0.85rem 1rem', borderBottom: `2px solid ${tokens.border}`, color: tokens.textSecondary, fontWeight: 600, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap' };
  const tdStyle: React.CSSProperties = { padding: '0.85rem 1rem', borderBottom: `1px solid ${tokens.border}`, color: tokens.textPrimary, verticalAlign: 'middle' };
  const detailBoxStyle: React.CSSProperties = { marginBottom: '1.25rem', padding: '1.25rem', border: `1px solid ${tokens.border}`, borderRadius: 10, background: tokens.background };

  const filteredTransactions = useMemo(() => {
    const list = (data?.transactions ?? []) as Array<Record<string, unknown>>;
    return list.filter((tx) => {
      if (txFilterActor && !String(tx.actor ?? '').toLowerCase().includes(txFilterActor.toLowerCase())) return false;
      if (txFilterAction && !String(tx.action ?? '').toLowerCase().includes(txFilterAction.toLowerCase())) return false;
      if (txFilterBlock && String(tx.block ?? '') !== txFilterBlock.trim()) return false;
      if (txFilterStatus && String(tx.status ?? '') !== txFilterStatus) return false;
      return true;
    });
  }, [data, txFilterActor, txFilterAction, txFilterBlock, txFilterStatus]);

  return (
    <div style={{ minHeight: '100vh', background: tokens.background, color: tokens.textPrimary, fontSize: 15 }}>
      <header
        style={{
          borderBottom: `1px solid ${tokens.border}`,
          background: tokens.surface,
          width: '100%',
        }}
      >
        <div
          style={{
            maxWidth: 1440,
            width: '100%',
            margin: '0 auto',
            padding: '1.1rem clamp(1.25rem, 3vw, 2.5rem)',
            display: 'flex',
            flexWrap: 'wrap',
            gap: '1rem',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              {initialHostTheme?.logoUrl && (
                <img
                  src={initialHostTheme.logoUrl}
                  alt={brandTitle}
                  width={26}
                  height={26}
                  style={{ borderRadius: 6, objectFit: 'contain', flexShrink: 0 }}
                />
              )}
              <span
                aria-hidden="true"
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: '50%',
                  background: initialHealth?.ok ? tokens.success : tokens.gold,
                  display: 'inline-block',
                  flexShrink: 0,
                }}
              />
              <h1 style={{ color: accentColor, margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>{brandTitle}</h1>
            </div>
            <div style={{ fontSize: 13, color: tokens.textSecondary, paddingLeft: '1.25rem' }}>
              {initialHealth?.ok
                ? `${tExplorer('explorer.connected', locale)} (${initialHealth.mode ?? 'local'})`
                : tExplorer('explorer.waiting', locale)}
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center', flex: '1 1 360px', justifyContent: 'flex-end' }}>
            <form onSubmit={handleSearchSubmit} style={{ display: 'flex', gap: '0.5rem', flex: '1 1 300px', maxWidth: 520 }}>
              <input
                name="q"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tExplorer('explorer.search.placeholder', locale)}
                aria-label={tExplorer('explorer.search.button', locale)}
                style={{
                  flex: 1,
                  minWidth: 220,
                  padding: '0.65rem 0.9rem',
                  border: `1px solid ${tokens.border}`,
                  borderRadius: 8,
                  background: tokens.background,
                  color: tokens.textPrimary,
                  fontSize: 14,
                }}
              />
              <button
                type="submit"
                style={{ padding: '0.65rem 1.2rem', background: accentColor, color: '#FFFFFF', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600, fontSize: 14, whiteSpace: 'nowrap' }}
              >
                {tExplorer('explorer.search.button', locale)}
              </button>
            </form>
            <button
              type="button"
              onClick={() => setThemeMode((m) => (m === 'light' ? 'dark' : 'light'))}
              style={{ padding: '0.65rem 1rem', borderRadius: 8, border: `1px solid ${tokens.border}`, background: tokens.background, color: tokens.textPrimary, cursor: 'pointer', fontSize: 14, fontWeight: 500, whiteSpace: 'nowrap' }}
            >
              {tExplorer('explorer.theme.toggle', locale)} ({themeMode})
            </button>
          </div>
        </div>
      </header>

      <main style={{ maxWidth: 1440, width: '100%', margin: '0 auto', padding: '1.75rem clamp(1.25rem, 3vw, 2.5rem) 3rem' }}>
        <nav aria-label={tExplorer('explorer.title', locale)} style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1.5rem' }}>
          {EXPLORER_NAV.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              onClick={() => setSection(item.id)}
              style={{
                padding: '0.55rem 1rem',
                borderRadius: 8,
                textDecoration: 'none',
                fontSize: 14,
                fontWeight: 600,
                background: section === item.id ? accentColor : tokens.surface,
                color: section === item.id ? '#FFFFFF' : tokens.textPrimary,
                border: `1px solid ${section === item.id ? accentColor : tokens.border}`,
              }}
            >
              {tExplorer(item.labelKey, locale)}
            </Link>
          ))}
        </nav>

        {/* Stats bar (EXP-004) */}
        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '1rem', marginBottom: '1.75rem' }}>
          {[
            { label: tExplorer('explorer.stats.latestBlock', locale), value: String(stats.blockHeight ?? 0), highlight: true },
            { label: tExplorer('explorer.stats.blockInterval', locale), value: `${stats.finalityMs ?? 1500} ms`, highlight: false },
            { label: tExplorer('explorer.stats.totalTx', locale), value: String(stats.totalTransactions ?? ((data?.transactions as unknown[] | undefined)?.length ?? 0)), highlight: false },
            { label: tExplorer('explorer.stats.validators', locale), value: String(stats.validators ?? 3), highlight: false },
            { label: tExplorer('explorer.stats.rate', locale), value: `${stats.rateTps ?? 0} tx/s`, highlight: false },
          ].map((stat) => (
            <div
              key={stat.label}
              style={{
                padding: '1.15rem 1.25rem',
                borderRadius: 12,
                border: `1px solid ${tokens.border}`,
                borderTop: stat.highlight ? `3px solid ${accentColor}` : `1px solid ${tokens.border}`,
                background: tokens.surface,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 500, color: tokens.textSecondary }}>{stat.label}</div>
              <div style={{ fontSize: 28, fontWeight: 700, marginTop: 6, fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }}>{stat.value}</div>
            </div>
          ))}
        </section>

        {liveBanner && (
          <div style={{ marginBottom: '1rem', padding: '0.6rem 0.9rem', borderRadius: 6, border: `1px solid ${tokens.success}`, background: tokens.surface, fontSize: 13 }}>
            {liveBanner}
          </div>
        )}

        {classification && (
          <div style={{ marginBottom: '1rem', fontSize: 13, color: tokens.textSecondary }}>
            {tExplorer('explorer.search.classified', locale)} <strong>{classification.kind}</strong>.
          </div>
        )}

        {section === 'verify' ? (
          <div style={{ display: 'grid', gap: '1.25rem' }}>
            <section style={{ padding: '1.25rem', border: `1px solid ${tokens.border}`, borderRadius: 8, background: tokens.surface }}>
              <h2 style={{ marginTop: 0 }}>{tExplorer('explorer.verify.title', locale)}</h2>
              <p style={{ color: tokens.textSecondary }}>{tExplorer('explorer.verify.subtitle', locale)}</p>
              <div style={{ display: 'grid', gap: '0.75rem', maxWidth: 680 }}>
                <input
                  value={proofChainRoot}
                  onChange={(e) => setProofChainRoot(e.target.value)}
                  placeholder={tExplorer('explorer.verify.rootPlaceholder', locale)}
                  style={{ padding: '0.5rem 0.75rem', border: `1px solid ${tokens.border}`, borderRadius: 6, background: tokens.background, color: tokens.textPrimary }}
                />
                <input
                  value={proofSiblings}
                  onChange={(e) => setProofSiblings(e.target.value)}
                  placeholder={tExplorer('explorer.verify.siblingsPlaceholder', locale)}
                  style={{ padding: '0.5rem 0.75rem', border: `1px solid ${tokens.border}`, borderRadius: 6, background: tokens.background, color: tokens.textPrimary }}
                />
                <textarea
                  rows={5}
                  value={proofRecordJson}
                  onChange={(e) => setProofRecordJson(e.target.value)}
                  placeholder={tExplorer('explorer.verify.recordPlaceholder', locale)}
                  style={{ padding: '0.5rem 0.75rem', border: `1px solid ${tokens.border}`, borderRadius: 6, fontFamily: 'monospace', background: tokens.background, color: tokens.textPrimary }}
                />
                <div>
                  <button
                    type="button"
                    onClick={handleVerifyProofInBrowser}
                    style={{ padding: '0.5rem 1rem', background: accentColor, color: '#FFFFFF', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 600 }}
                  >
                    {tExplorer('explorer.verify.button', locale)}
                  </button>
                </div>
                {proofResult && (
                  <div style={{ padding: '0.75rem 1rem', borderRadius: 6, border: `1px solid ${proofResult.valid ? tokens.success : '#DC2626'}`, background: tokens.background, color: proofResult.valid ? tokens.success : '#DC2626' }}>
                    {proofResult.reason}
                  </div>
                )}
              </div>
            </section>

            <section style={{ padding: '1.25rem', border: `1px solid ${tokens.border}`, borderRadius: 8, background: tokens.surface }}>
              <h2 style={{ marginTop: 0 }}>{tExplorer('explorer.verify.contractTitle', locale)}</h2>
              <p style={{ color: tokens.textSecondary }}>{tExplorer('explorer.verify.contractSubtitle', locale)}</p>
              <div style={{ display: 'grid', gap: '0.75rem', maxWidth: 680 }}>
                <input
                  value={contractHash}
                  onChange={(e) => setContractHash(e.target.value)}
                  placeholder={tExplorer('explorer.verify.contractHashPlaceholder', locale)}
                  style={{ padding: '0.5rem 0.75rem', border: `1px solid ${tokens.border}`, borderRadius: 6, background: tokens.background, color: tokens.textPrimary }}
                />
                <textarea
                  rows={4}
                  value={contractSourceJson}
                  onChange={(e) => setContractSourceJson(e.target.value)}
                  placeholder={tExplorer('explorer.verify.contractSourcePlaceholder', locale)}
                  style={{ padding: '0.5rem 0.75rem', border: `1px solid ${tokens.border}`, borderRadius: 6, fontFamily: 'monospace', background: tokens.background, color: tokens.textPrimary }}
                />
                <div>
                  <button
                    type="button"
                    onClick={handleVerifyContractSource}
                    style={{ padding: '0.5rem 1rem', background: accentColor, color: '#FFFFFF', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 600 }}
                  >
                    {tExplorer('explorer.verify.contractButton', locale)}
                  </button>
                </div>
                {contractVerifyResult && (
                  <div style={{ padding: '0.75rem 1rem', borderRadius: 6, border: `1px solid ${contractVerifyResult.valid ? tokens.success : '#DC2626'}`, background: tokens.background, color: contractVerifyResult.valid ? tokens.success : '#DC2626' }}>
                    {contractVerifyResult.reason}
                  </div>
                )}
              </div>
            </section>
          </div>
        ) : (
          <section style={{ padding: '1.25rem', border: `1px solid ${tokens.border}`, borderRadius: 8, background: tokens.surface }}>
            <h2 style={{ marginTop: 0 }}>{tExplorer(`explorer.nav.${section}`, locale)}</h2>
            {loading && <p style={{ color: tokens.textSecondary }}>{tExplorer('explorer.loading', locale)}</p>}
            {!loading && error && (
              <div style={{ padding: '1rem', border: '1px solid #DC2626', borderRadius: 8, background: tokens.background, color: '#DC2626' }}>
                <strong>{error.message}</strong>
                <p style={{ margin: '0.25rem 0 0.75rem' }}>{error.fix}</p>
                <button
                  type="button"
                  onClick={() => { void loadSectionData(); }}
                  style={{ padding: '0.4rem 0.8rem', borderRadius: 6, border: '1px solid #DC2626', background: tokens.background, color: '#DC2626', cursor: 'pointer' }}
                >
                  {tExplorer('explorer.error.retry', locale)}
                </button>
              </div>
            )}

            {!loading && !error && section === 'overview' && (
              <div style={{ display: 'grid', gap: '1.5rem' }}>
                {((data?.recentBlocks ?? []) as Array<Record<string, unknown>>).length > 0 && (
                  <div style={{ overflowX: 'auto' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                      <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{tExplorer('explorer.nav.blocks', locale)}</h3>
                      <Link
                        href="/?section=blocks"
                        onClick={() => setSection('blocks')}
                        style={{ color: accentColor, fontSize: 13, fontWeight: 600, textDecoration: 'none' }}
                      >
                        {tExplorer('explorer.overview.viewAll', locale)} →
                      </Link>
                    </div>
                    <table style={tableStyle}>
                      <thead>
                        <tr>
                          <th style={thStyle}>{tExplorer('explorer.col.height', locale)}</th>
                          <th style={thStyle}>{tExplorer('explorer.col.hash', locale)}</th>
                          <th style={thStyle}>{tExplorer('explorer.col.author', locale)}</th>
                          <th style={thStyle}>{tExplorer('explorer.col.txCount', locale)}</th>
                          <th style={thStyle}>{tExplorer('explorer.col.timestamp', locale)}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {((data?.recentBlocks ?? []) as Array<Record<string, unknown>>).slice(0, 8).map((b) => (
                          <tr key={String(b.height)}>
                            <td style={tdStyle}>
                              <button
                                type="button"
                                onClick={() => { setSection('blocks'); setSelectedBlock(b); }}
                                style={{ background: 'none', border: 'none', color: accentColor, fontWeight: 600, cursor: 'pointer', padding: 0, fontSize: 14 }}
                              >
                                #{String(b.height)}
                              </button>
                            </td>
                            <td style={tdStyle}><code>{String(b.hash ?? '').slice(0, 20)}...</code></td>
                            <td style={tdStyle}>{String(b.author ?? 'validator-1')}</td>
                            <td style={tdStyle}>{String(b.txCount ?? 0)}</td>
                            <td style={tdStyle}>{String(b.timestamp ?? '')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {((data?.recentTransactions ?? []) as Array<Record<string, unknown>>).length > 0 && (
                  <div style={{ overflowX: 'auto' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                      <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{tExplorer('explorer.nav.transactions', locale)}</h3>
                      <Link
                        href="/?section=transactions"
                        onClick={() => setSection('transactions')}
                        style={{ color: accentColor, fontSize: 13, fontWeight: 600, textDecoration: 'none' }}
                      >
                        {tExplorer('explorer.overview.viewAll', locale)} →
                      </Link>
                    </div>
                    <table style={tableStyle}>
                      <thead>
                        <tr>
                          <th style={thStyle}>{tExplorer('explorer.col.hash', locale)}</th>
                          <th style={thStyle}>{tExplorer('explorer.col.actor', locale)}</th>
                          <th style={thStyle}>{tExplorer('explorer.col.action', locale)}</th>
                          <th style={thStyle}>{tExplorer('explorer.col.block', locale)}</th>
                          <th style={thStyle}>{tExplorer('explorer.col.status', locale)}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {((data?.recentTransactions ?? []) as Array<Record<string, unknown>>).slice(0, 8).map((tx) => (
                          <tr key={String(tx.hash)}>
                            <td style={tdStyle}>
                              <button
                                type="button"
                                onClick={() => { setSection('transactions'); setSelectedTx(tx); }}
                                style={{ background: 'none', border: 'none', color: accentColor, fontWeight: 600, cursor: 'pointer', padding: 0, fontSize: 14 }}
                              >
                                <code>{String(tx.hash ?? '').slice(0, 18)}...</code>
                              </button>
                            </td>
                            <td style={tdStyle}>{String(tx.actor ?? 'system')}</td>
                            <td style={tdStyle}>{String(tx.action ?? '')}</td>
                            <td style={tdStyle}>#{String(tx.block ?? 0)}</td>
                            <td style={tdStyle}>{String(tx.status ?? 'finalized')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div style={{ overflowX: 'auto' }}>
                  <h3 style={{ margin: '0 0 0.75rem', fontSize: 16, fontWeight: 600 }}>{tExplorer('explorer.overview.deployments', locale)}</h3>
                  {((data?.deployments ?? []) as Array<Record<string, unknown>>).length === 0 ? (
                    <p style={{ color: tokens.textSecondary, margin: 0 }}>{tExplorer('explorer.empty', locale)}</p>
                  ) : (
                    <table style={tableStyle}>
                      <thead>
                        <tr>
                          <th style={thStyle}>{tExplorer('explorer.col.deployment', locale)}</th>
                          <th style={thStyle}>{tExplorer('explorer.col.status', locale)}</th>
                          <th style={thStyle}>{tExplorer('explorer.col.target', locale)}</th>
                          <th style={thStyle}>{tExplorer('explorer.col.blueprintHash', locale)}</th>
                          <th style={thStyle}>{tExplorer('explorer.col.updated', locale)}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {((data?.deployments ?? []) as Array<Record<string, unknown>>).map((d) => (
                          <tr key={String(d.id)}>
                            <td style={tdStyle}>{String(d.id)}</td>
                            <td style={tdStyle}>{String(d.status)}</td>
                            <td style={tdStyle}>{String(d.target ?? 'local')}</td>
                            <td style={tdStyle}><code>{String(d.blueprintHash ?? '').slice(0, 18)}...</code></td>
                            <td style={tdStyle}>{String(d.updatedAt ?? '')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}

            {!loading && !error && section === 'blocks' && (
              <div style={{ overflowX: 'auto' }}>
                {selectedBlock && (
                  <div style={detailBoxStyle}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                      <button type="button" onClick={() => setSelectedBlock(null)} style={{ cursor: 'pointer' }}>{tExplorer('explorer.back', locale)}</button>
                      <Link href={`/blocks/${encodeURIComponent(String(selectedBlock.height))}`} style={{ color: accentColor, fontSize: 13, fontWeight: 600, textDecoration: 'none' }}>
                        /blocks/{String(selectedBlock.height)} →
                      </Link>
                    </div>
                    <div><strong>{tExplorer('explorer.col.height', locale)}:</strong> {String(selectedBlock.height)}</div>
                    <div><strong>{tExplorer('explorer.col.hash', locale)}:</strong> <code>{String(selectedBlock.hash)}</code></div>
                    <div><strong>{tExplorer('explorer.col.author', locale)}:</strong> {String(selectedBlock.author)} ({tExplorer('explorer.col.slotRank', locale)} {String(selectedBlock.slotRank ?? 1)})</div>
                    <div><strong>{tExplorer('explorer.col.txCount', locale)}:</strong> {String(selectedBlock.txCount ?? 0)}</div>
                    <div><strong>{tExplorer('explorer.col.commitWeight', locale)}:</strong> {String(selectedBlock.commitWeight ?? 100)}%</div>
                    <div><strong>{tExplorer('explorer.col.timestamp', locale)}:</strong> {String(selectedBlock.timestamp ?? '')}</div>
                    <div><strong>{tExplorer('explorer.col.committee', locale)}:</strong> {Array.isArray(selectedBlock.committee) ? selectedBlock.committee.join(', ') : 'validator-1'}</div>
                    <div><strong>{tExplorer('explorer.col.domainRoots', locale)}:</strong> {Array.isArray(selectedBlock.domainRoots) ? selectedBlock.domainRoots.join(', ') : ''}</div>
                  </div>
                )}
                {((data?.blocks ?? []) as Array<Record<string, unknown>>).length === 0 ? (
                  <p style={{ color: tokens.textSecondary }}>{tExplorer('explorer.empty', locale)}</p>
                ) : (
                  <table style={tableStyle}>
                    <thead>
                      <tr>
                        <th style={thStyle}>{tExplorer('explorer.col.height', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.hash', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.author', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.slotRank', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.txCount', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.commitWeight', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.timestamp', locale)}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {((data?.blocks ?? []) as Array<Record<string, unknown>>).map((b) => (
                        <tr key={String(b.height)} onClick={() => setSelectedBlock(b)} style={{ cursor: 'pointer' }}>
                          <td style={tdStyle}>{String(b.height)}</td>
                          <td style={tdStyle}><code>{String(b.hash).slice(0, 18)}...</code></td>
                          <td style={tdStyle}>{String(b.author ?? 'validator-1')}</td>
                          <td style={tdStyle}>{String(b.slotRank ?? 1)}</td>
                          <td style={tdStyle}>{String(b.txCount ?? 0)}</td>
                          <td style={tdStyle}>{String(b.commitWeight ?? 100)}%</td>
                          <td style={tdStyle}>{String(b.timestamp ?? '')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {!loading && !error && section === 'transactions' && (
              <div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem', alignItems: 'center' }}>
                  <input placeholder={tExplorer('explorer.tx.filterActor', locale)} value={txFilterActor} onChange={(e) => setTxFilterActor(e.target.value)} style={{ padding: '0.35rem 0.6rem', border: `1px solid ${tokens.border}`, borderRadius: 6 }} />
                  <input placeholder={tExplorer('explorer.tx.filterAction', locale)} value={txFilterAction} onChange={(e) => setTxFilterAction(e.target.value)} style={{ padding: '0.35rem 0.6rem', border: `1px solid ${tokens.border}`, borderRadius: 6 }} />
                  <input placeholder={tExplorer('explorer.tx.filterBlock', locale)} value={txFilterBlock} onChange={(e) => setTxFilterBlock(e.target.value)} style={{ padding: '0.35rem 0.6rem', border: `1px solid ${tokens.border}`, borderRadius: 6, width: 110 }} />
                  <select value={txFilterStatus} onChange={(e) => setTxFilterStatus(e.target.value)} style={{ padding: '0.35rem 0.6rem', border: `1px solid ${tokens.border}`, borderRadius: 6 }}>
                    <option value="">{tExplorer('explorer.tx.allStatuses', locale)}</option>
                    <option value="finalized">finalized</option>
                    <option value="pending">pending</option>
                  </select>
                  <button type="button" onClick={() => setTxFromBlock((b) => Math.max(0, b - 1))} style={{ padding: '0.35rem 0.6rem', borderRadius: 6, border: `1px solid ${tokens.border}`, cursor: 'pointer' }}>
                    {tExplorer('explorer.tx.olderBlocks', locale)}
                  </button>
                  {txFromBlock > 0 && (
                    <button type="button" onClick={() => setTxFromBlock((b) => b + 1)} style={{ padding: '0.35rem 0.6rem', borderRadius: 6, border: `1px solid ${tokens.border}`, cursor: 'pointer' }}>
                      {tExplorer('explorer.tx.newerBlocks', locale)}
                    </button>
                  )}
                </div>

                {selectedTx && (
                  <div style={detailBoxStyle}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                      <button type="button" onClick={() => setSelectedTx(null)} style={{ cursor: 'pointer' }}>{tExplorer('explorer.back', locale)}</button>
                      <Link href={`/transactions/${encodeURIComponent(String(selectedTx.hash))}`} style={{ color: accentColor, fontSize: 13, fontWeight: 600, textDecoration: 'none' }}>
                        /transactions/{String(selectedTx.hash).slice(0, 12)}... →
                      </Link>
                    </div>
                    <div><strong>{tExplorer('explorer.col.hash', locale)}:</strong> <code>{String(selectedTx.hash)}</code></div>
                    <div><strong>{tExplorer('explorer.col.actor', locale)}:</strong> {String(selectedTx.actor)}</div>
                    <div><strong>{tExplorer('explorer.col.action', locale)}:</strong> {String(selectedTx.action)}</div>
                    <div><strong>{tExplorer('explorer.col.class', locale)}:</strong> {String(selectedTx.class ?? 'routine')}</div>
                    <div><strong>{tExplorer('explorer.col.domain', locale)}:</strong> {String(selectedTx.domain ?? 'default')}</div>
                    <div><strong>{tExplorer('explorer.col.status', locale)}:</strong> {String(selectedTx.status)}</div>
                    <div style={{ marginTop: '0.5rem' }}>
                      <strong>{tExplorer('explorer.tx.inclusionProof', locale)}:</strong>{' '}
                      <code>{JSON.stringify(selectedTx.inclusionProof ?? {})}</code>
                    </div>
                    <div style={{ marginTop: '0.5rem' }}>
                      <strong>{tExplorer('explorer.tx.linkedEvents', locale)}:</strong>{' '}
                      {JSON.stringify(selectedTx.linkedEvents ?? [])}
                    </div>
                  </div>
                )}

                {filteredTransactions.length === 0 ? (
                  <p style={{ color: tokens.textSecondary }}>{tExplorer('explorer.empty', locale)}</p>
                ) : (
                  <table style={tableStyle}>
                    <thead>
                      <tr>
                        <th style={thStyle}>{tExplorer('explorer.col.hash', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.actor', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.action', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.class', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.domain', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.block', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.status', locale)}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredTransactions.map((tx) => (
                        <tr key={String(tx.hash)} onClick={() => setSelectedTx(tx)} style={{ cursor: 'pointer' }}>
                          <td style={tdStyle}><code>{String(tx.hash).slice(0, 18)}...</code></td>
                          <td style={tdStyle}>{String(tx.actor)}</td>
                          <td style={tdStyle}>{String(tx.action)}</td>
                          <td style={tdStyle}>{String(tx.class ?? 'routine')}</td>
                          <td style={tdStyle}>{String(tx.domain ?? 'default')}</td>
                          <td style={tdStyle}>{String(tx.block ?? 1)}</td>
                          <td style={tdStyle}>{String(tx.status)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {/* Bridge messages beside transactions (EXP-013) */}
                {((data?.bridgeMessages ?? []) as Array<Record<string, unknown>>).length > 0 && (
                  <div style={{ marginTop: '1.25rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.5rem' }}>
                      <h3 style={{ margin: 0 }}>{tExplorer('explorer.bridge.title', locale)}</h3>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: 13, color: tokens.textSecondary, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          role="switch"
                          aria-checked={showPrivateBridgeMessages}
                          checked={showPrivateBridgeMessages}
                          onChange={(e) => setShowPrivateBridgeMessages(e.target.checked)}
                        />
                        {tExplorer('explorer.bridge.showPrivateSwitch', locale)}
                      </label>
                    </div>
                    <table style={tableStyle}>
                      <thead>
                        <tr>
                          <th style={thStyle}>{tExplorer('explorer.bridge.endpoints', locale)}</th>
                          <th style={thStyle}>{tExplorer('explorer.col.commitment', locale)}</th>
                          <th style={thStyle}>{tExplorer('explorer.bridge.parties', locale)}</th>
                          <th style={thStyle}>{tExplorer('explorer.bridge.nonceAnchor', locale)}</th>
                          <th style={thStyle}>{tExplorer('explorer.bridge.published', locale)}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {((data?.bridgeMessages ?? []) as Array<Record<string, unknown>>)
                          .filter((bm) => showPrivateBridgeMessages || Boolean(bm.published))
                          .map((bm) => (
                          <tr key={String(bm.id)}>
                            <td style={tdStyle}>{String(bm.sourceEndpoint)} → {String(bm.targetEndpoint)}</td>
                            <td style={tdStyle}><code>{String(bm.commitment).slice(0, 18)}...</code></td>
                            <td style={tdStyle}>{String(bm.sender)} → {String(bm.recipient)}</td>
                            <td style={tdStyle}>{String(bm.nonce)} / {String(bm.anchor)}</td>
                            <td style={tdStyle}>{bm.published ? tExplorer('explorer.bridge.yes', locale) : tExplorer('explorer.bridge.private', locale)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {!loading && !error && section === 'records' && (
              <div>
                {((data?.collections ?? []) as Array<{ name: string; privacyClass: string; count: number }>).length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem', alignItems: 'center' }}>
                    <strong>{tExplorer('explorer.records.collections', locale)}:</strong>
                    <button type="button" onClick={() => setSelectedCollection('')} style={{ padding: '0.3rem 0.6rem', borderRadius: 6, border: `1px solid ${tokens.border}`, cursor: 'pointer', fontWeight: selectedCollection === '' ? 700 : 400 }}>
                      {tExplorer('explorer.records.allCollections', locale)}
                    </button>
                    {((data?.collections ?? []) as Array<{ name: string; privacyClass: string; count: number }>).map((c) => (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => setSelectedCollection(c.name)}
                        style={{ padding: '0.3rem 0.6rem', borderRadius: 6, border: `1px solid ${tokens.border}`, cursor: 'pointer', fontWeight: selectedCollection === c.name ? 700 : 400 }}
                      >
                        {c.name} ({c.count})
                      </button>
                    ))}
                  </div>
                )}

                {selectedRecord && (
                  <div style={detailBoxStyle}>
                    <button type="button" onClick={() => setSelectedRecord(null)} style={{ marginBottom: '0.5rem', cursor: 'pointer' }}>{tExplorer('explorer.back', locale)}</button>
                    <div><strong>{tExplorer('explorer.col.collection', locale)}:</strong> {String(selectedRecord.collection)}</div>
                    <div><strong>{tExplorer('explorer.col.recordKey', locale)}:</strong> {String(selectedRecord.recordKey)}</div>
                    <div><strong>{tExplorer('explorer.col.privacyClass', locale)}:</strong> {String(selectedRecord.privacyClass)}</div>
                    <div><strong>{tExplorer('explorer.col.commitment', locale)}:</strong> <code>{String(selectedRecord.commitment)}</code></div>
                    <div><strong>{tExplorer('explorer.col.content', locale)}:</strong> {selectedRecord.value === null ? tExplorer('explorer.records.encrypted', locale) : JSON.stringify(selectedRecord.value)}</div>
                    <div><strong>{tExplorer('explorer.records.versionHistory', locale)}:</strong> {JSON.stringify(selectedRecord.versionHistory ?? [])}</div>
                    <button
                      type="button"
                      onClick={() => {
                        setProofChainRoot(String(selectedRecord.commitment ?? ''));
                        setProofRecordJson(selectedRecord.value === null ? '{}' : JSON.stringify(selectedRecord.value));
                        setSection('verify');
                      }}
                      style={{ marginTop: '0.5rem', padding: '0.35rem 0.7rem', borderRadius: 6, background: accentColor, color: '#FFFFFF', border: 'none', cursor: 'pointer' }}
                    >
                      {tExplorer('explorer.records.openInVerify', locale)}
                    </button>
                  </div>
                )}

                {((data?.items ?? []) as Array<Record<string, unknown>>).length === 0 ? (
                  <p style={{ color: tokens.textSecondary }}>{tExplorer('explorer.empty', locale)}</p>
                ) : (
                  <table style={tableStyle}>
                    <thead>
                      <tr>
                        <th style={thStyle}>{tExplorer('explorer.col.collection', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.recordKey', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.privacyClass', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.commitment', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.content', locale)}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {((data?.items ?? []) as Array<Record<string, unknown>>).map((r, i) => (
                        <tr key={`${String(r.collection)}-${String(r.recordKey)}-${i}`} onClick={() => setSelectedRecord(r)} style={{ cursor: 'pointer' }}>
                          <td style={tdStyle}>{String(r.collection)}</td>
                          <td style={tdStyle}>{String(r.recordKey)}</td>
                          <td style={tdStyle}>{String(r.privacyClass)}</td>
                          <td style={tdStyle}><code>{String(r.commitment).slice(0, 18)}...</code></td>
                          <td style={tdStyle}>{r.value === null ? tExplorer('explorer.records.encrypted', locale) : JSON.stringify(r.value)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {!loading && !error && section === 'accounts' && (
              <div>
                <div style={{ marginBottom: '0.75rem' }}>
                  <strong>{tExplorer('explorer.col.account', locale)}:</strong> {String(data?.address ?? 'relayer')} &nbsp;|&nbsp;{' '}
                  <strong>{tExplorer('explorer.col.roles', locale)}:</strong> {Array.isArray(data?.roles) ? data.roles.join(', ') : 'member'}
                </div>
                {((data?.transactions ?? []) as Array<Record<string, unknown>>).length === 0 ? (
                  <p style={{ color: tokens.textSecondary }}>{tExplorer('explorer.empty', locale)}</p>
                ) : (
                  <table style={tableStyle}>
                    <thead>
                      <tr>
                        <th style={thStyle}>{tExplorer('explorer.col.hash', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.action', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.status', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.timestamp', locale)}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {((data?.transactions ?? []) as Array<Record<string, unknown>>).map((t) => (
                        <tr key={String(t.hash)}>
                          <td style={tdStyle}><code>{String(t.hash).slice(0, 18)}...</code></td>
                          <td style={tdStyle}>{String(t.action)}</td>
                          <td style={tdStyle}>{String(t.status)}</td>
                          <td style={tdStyle}>{String(t.timestamp ?? '')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {!loading && !error && section === 'contracts' && (
              <div style={{ overflowX: 'auto' }}>
                {selectedContract && (
                  <div style={detailBoxStyle}>
                    <button type="button" onClick={() => setSelectedContract(null)} style={{ marginBottom: '0.5rem', cursor: 'pointer' }}>{tExplorer('explorer.back', locale)}</button>
                    <div><strong>{tExplorer('explorer.col.name', locale)}:</strong> {String(selectedContract.name)}</div>
                    <div><strong>{tExplorer('explorer.col.substrate', locale)}:</strong> {String(selectedContract.substrate)}</div>
                    <div><strong>{tExplorer('explorer.col.blueprintHash', locale)}:</strong> <code>{String(selectedContract.blueprintHash)}</code></div>
                    <div><strong>{tExplorer('explorer.contracts.artefacts', locale)}:</strong> {JSON.stringify(selectedContract.artefacts ?? {})}</div>
                  </div>
                )}
                {((data?.items ?? []) as Array<Record<string, unknown>>).length === 0 ? (
                  <p style={{ color: tokens.textSecondary }}>{tExplorer('explorer.empty', locale)}</p>
                ) : (
                  <table style={tableStyle}>
                    <thead>
                      <tr>
                        <th style={thStyle}>{tExplorer('explorer.col.name', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.substrate', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.blueprintHash', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.status', locale)}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {((data?.items ?? []) as Array<Record<string, unknown>>).map((c) => (
                        <tr key={String(c.id)} onClick={() => setSelectedContract(c)} style={{ cursor: 'pointer' }}>
                          <td style={tdStyle}>{String(c.name)}</td>
                          <td style={tdStyle}>{String(c.substrate)}</td>
                          <td style={tdStyle}><code>{String(c.blueprintHash).slice(0, 18)}...</code></td>
                          <td style={tdStyle}>{String(c.status)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {!loading && !error && section === 'validators' && (
              <div style={{ overflowX: 'auto' }}>
                {selectedValidator && (
                  <div style={detailBoxStyle}>
                    <button type="button" onClick={() => setSelectedValidator(null)} style={{ marginBottom: '0.5rem', cursor: 'pointer' }}>{tExplorer('explorer.back', locale)}</button>
                    <div><strong>{tExplorer('explorer.col.identity', locale)}:</strong> <code>{String(selectedValidator.identity)}</code></div>
                    <div><strong>{tExplorer('explorer.col.standing', locale)}:</strong> {String(selectedValidator.standing)}</div>
                    <div><strong>{tExplorer('explorer.col.uptime', locale)}:</strong> {String(selectedValidator.uptimePct ?? 0)}%</div>
                    <div><strong>{tExplorer('explorer.col.authoredMissed', locale)}:</strong> {String(selectedValidator.authoredBlocks ?? 0)} / {String(selectedValidator.missedSlots ?? 0)}</div>
                    <div><strong>{tExplorer('explorer.col.participation', locale)}:</strong> {String(selectedValidator.participationPct ?? 0)}%</div>
                    <div><strong>{tExplorer('explorer.col.penalties', locale)}:</strong> {String(selectedValidator.penalties ?? 0)}</div>
                    <div><strong>{tExplorer('explorer.validators.breakdown', locale)}:</strong> {JSON.stringify(selectedValidator.breakdown ?? {})}</div>
                    <div><strong>{tExplorer('explorer.validators.custody', locale)}:</strong> {JSON.stringify(selectedValidator.custodyChallenges ?? {})}</div>
                  </div>
                )}
                {((data?.items ?? []) as Array<Record<string, unknown>>).length === 0 ? (
                  <p style={{ color: tokens.textSecondary }}>{tExplorer('explorer.empty', locale)}</p>
                ) : (
                  <table style={tableStyle}>
                    <thead>
                      <tr>
                        <th style={thStyle}>{tExplorer('explorer.col.identity', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.standing', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.uptime', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.authoredMissed', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.participation', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.penalties', locale)}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {((data?.items ?? []) as Array<Record<string, unknown>>).map((v) => (
                        <tr key={String(v.id)} onClick={() => setSelectedValidator(v)} style={{ cursor: 'pointer' }}>
                          <td style={tdStyle}><code>{String(v.identity)}</code></td>
                          <td style={tdStyle}>{String(v.standing)}</td>
                          <td style={tdStyle}>{String(v.uptimePct)}%</td>
                          <td style={tdStyle}>{String(v.authoredBlocks)} / {String(v.missedSlots)}</td>
                          <td style={tdStyle}>{String(v.participationPct)}%</td>
                          <td style={tdStyle}>{String(v.penalties)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {!loading && !error && section === 'governance' && (
              <div style={{ overflowX: 'auto' }}>
                {selectedProposal && (
                  <div style={detailBoxStyle}>
                    <button type="button" onClick={() => setSelectedProposal(null)} style={{ marginBottom: '0.5rem', cursor: 'pointer' }}>{tExplorer('explorer.back', locale)}</button>
                    <div><strong>{tExplorer('explorer.col.proposal', locale)}:</strong> {String(selectedProposal.title)}</div>
                    <div><strong>{tExplorer('explorer.col.outcome', locale)}:</strong> {String(selectedProposal.outcome ?? 'active')}</div>
                    <div><strong>{tExplorer('explorer.governance.votes', locale)}:</strong> {JSON.stringify(selectedProposal.votes ?? [])}</div>
                    <div><strong>{tExplorer('explorer.governance.executed', locale)}:</strong> {JSON.stringify(selectedProposal.executedChanges ?? [])}</div>
                  </div>
                )}
                {((data?.items ?? []) as Array<Record<string, unknown>>).length === 0 ? (
                  <p style={{ color: tokens.textSecondary }}>{tExplorer('explorer.empty', locale)}</p>
                ) : (
                  <table style={tableStyle}>
                    <thead>
                      <tr>
                        <th style={thStyle}>{tExplorer('explorer.col.proposal', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.class', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.quorum', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.outcome', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.status', locale)}</th>
                        <th style={thStyle}>{tExplorer('explorer.col.updated', locale)}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {((data?.items ?? []) as Array<Record<string, unknown>>).map((g) => (
                        <tr key={String(g.id)} onClick={() => setSelectedProposal(g)} style={{ cursor: 'pointer' }}>
                          <td style={tdStyle}>{String(g.title)}</td>
                          <td style={tdStyle}>{String(g.class)}</td>
                          <td style={tdStyle}>{String(g.quorumPct)}%</td>
                          <td style={tdStyle}>{String(g.outcome ?? 'active')}</td>
                          <td style={tdStyle}>{String(g.status)}</td>
                          <td style={tdStyle}>{String(g.updatedAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
