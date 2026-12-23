'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { CeruleaThemeMode } from '../../../../packages/ui-tokens/src/index';
import { tExplorer, type ExplorerLocale } from '../lib/i18n';
import { classifySearchQuery, type ExplorerSection } from '../lib/verify';
import ExplorerShell, { type ExplorerChainOption } from './screens/ExplorerShell';
import OverviewScreen, { type OverviewStats } from './screens/OverviewScreen';
import BlocksScreen from './screens/BlocksScreen';
import TransactionsScreen from './screens/TransactionsScreen';
import RecordsScreen from './screens/RecordsScreen';
import AccountsScreen from './screens/AccountsScreen';
import ContractsScreen from './screens/ContractsScreen';
import ValidatorsScreen from './screens/ValidatorsScreen';
import GovernanceScreen from './screens/GovernanceScreen';
import VerifyScreen from './screens/VerifyScreen';
import SystemStatesScreen from './screens/SystemStatesScreen';

export interface ExplorerHostTheme {
  brandName?: string;
  logoUrl?: string;
  accentColor?: string;
  goldColor?: string;
  mode?: CeruleaThemeMode;
  domain?: string;
}

export type ExplorerStats = OverviewStats;

interface ExplorerClientProps {
  apisUrl: string;
  initialSection: ExplorerSection;
  initialQuery: string;
  initialDeploymentId?: string;
  initialHealth: { ok: boolean; mode?: string } | null;
  initialHostTheme?: ExplorerHostTheme | null;
  initialStats?: ExplorerStats | null;
}

export default function ExplorerClient({
  apisUrl,
  initialSection,
  initialQuery,
  initialDeploymentId = 'public',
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
  const [stats, setStats] = useState<ExplorerStats>(initialStats ?? {});
  const [liveBanner, setLiveBanner] = useState<string | null>(null);

  const [selectedBlock, setSelectedBlock] = useState<Record<string, unknown> | null>(null);
  const [selectedTx, setSelectedTx] = useState<Record<string, unknown> | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<Record<string, unknown> | null>(null);
  const [selectedValidator, setSelectedValidator] = useState<Record<string, unknown> | null>(null);
  const [selectedProposal, setSelectedProposal] = useState<Record<string, unknown> | null>(null);
  const [selectedContract, setSelectedContract] = useState<Record<string, unknown> | null>(null);

  const [txFromBlock, setTxFromBlock] = useState(0);
  const [selectedCollection, setSelectedCollection] = useState('');
  const [verifyRoot, setVerifyRoot] = useState('');
  const [verifyRecord, setVerifyRecord] = useState('');
  const [chains, setChains] = useState<ExplorerChainOption[]>([]);
  const [selectedChain, setSelectedChain] = useState(initialDeploymentId || 'public');

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetch(`${apisUrl}/api/explorer/chains`, {
          cache: 'no-store',
          credentials: 'include',
        });
        if (!res.ok || !active) return;
        const parsed = (await res.json()) as { chains?: ExplorerChainOption[] };
        if (Array.isArray(parsed.chains)) {
          setChains(parsed.chains);
        }
      } catch {
        // Keep default public chain when chain list is unavailable
      }
    })();
    return () => {
      active = false;
    };
  }, [apisUrl]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('cerulea-explorer-theme');
      if (saved === 'light' || saved === 'dark') {
        setThemeMode(saved);
      }
    } catch { /* ignore storage access errors */ }
  }, []);

  useEffect(() => {
    document.documentElement.classList.remove('light', 'dark');
    document.documentElement.classList.add(themeMode);
    try {
      window.localStorage.setItem('cerulea-explorer-theme', themeMode);
    } catch { /* ignore storage access errors */ }
  }, [themeMode]);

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
      if (query.trim()) params.set('q', query.trim());
      if (selectedChain && selectedChain !== 'public') params.set('deploymentId', selectedChain);
      if (section === 'transactions' && txFromBlock > 0) params.set('fromBlock', String(txFromBlock));
      if (section === 'records' && selectedCollection) params.set('collection', selectedCollection);

      if (section === 'overview') {
        const chainQs = selectedChain && selectedChain !== 'public' ? `?deploymentId=${encodeURIComponent(selectedChain)}` : '';
        const fetchOpts: RequestInit = { cache: 'no-store', credentials: 'include' };
        const [ovRes, blkRes, txRes, stRes] = await Promise.allSettled([
          fetch(`${apisUrl}/api/explorer/overview${chainQs}`, fetchOpts),
          fetch(`${apisUrl}/api/explorer/blocks${chainQs}`, fetchOpts),
          fetch(`${apisUrl}/api/explorer/transactions${chainQs}`, fetchOpts),
          fetch(`${apisUrl}/api/explorer/stats${chainQs}`, fetchOpts),
        ]);
        const ov = ovRes.status === 'fulfilled' && ovRes.value.ok ? (await ovRes.value.json()) as Record<string, unknown> : {};
        const blk = blkRes.status === 'fulfilled' && blkRes.value.ok ? (await blkRes.value.json()) as Record<string, unknown> : {};
        const tx = txRes.status === 'fulfilled' && txRes.value.ok ? (await txRes.value.json()) as Record<string, unknown> : {};
        if (stRes.status === 'fulfilled' && stRes.value.ok) {
          const st = (await stRes.value.json()) as ExplorerStats;
          setStats((prev) => ({ ...prev, ...st }));
        }
        setData({
          ...ov,
          recentBlocks: Array.isArray(blk.blocks) ? blk.blocks : [],
          recentTransactions: Array.isArray(tx.transactions) ? tx.transactions : [],
        });
        setError(null);
        return;
      }

      let path: string;
      switch (section) {
        case 'blocks':
          path = '/api/explorer/blocks';
          break;
        case 'transactions':
          path = '/api/explorer/transactions';
          break;
        case 'records':
          path = '/api/explorer/records';
          break;
        case 'accounts':
          path = `/api/explorer/accounts/${encodeURIComponent(query.trim() || 'relayer')}`;
          break;
        case 'contracts':
          path = '/api/explorer/contracts';
          break;
        case 'validators':
          path = '/api/explorer/validators';
          break;
        case 'governance':
          path = '/api/explorer/governance';
          break;
        default:
          path = '/api/explorer/overview';
          break;
      }

      const qs = params.toString();
      const res = await fetch(`${apisUrl}${path}${qs ? `?${qs}` : ''}`, { cache: 'no-store', credentials: 'include' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const parsed = (await res.json()) as Record<string, unknown>;
      setData(parsed);
      setError(null);
    } catch {
      if (!silent) {
        setError({
          message: tExplorer('explorer.error.title', locale),
          fix: tExplorer('explorer.error.fix', locale),
        });
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [apisUrl, section, query, txFromBlock, selectedCollection, selectedChain, locale]);

  useEffect(() => {
    void loadSectionData();
  }, [loadSectionData]);

  useEffect(() => {
    let es: EventSource | null = null;
    try {
      es = new EventSource(`${apisUrl}/api/explorer/stream`);
      const applyStats = (ev: Event) => {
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
      };
      es.addEventListener('ready', applyStats);
      es.addEventListener('block', (ev) => {
        applyStats(ev);
        setLiveBanner(tExplorer('explorer.banner.liveUpdate', locale));
        if (section === 'overview' || section === 'blocks' || section === 'transactions') {
          void loadSectionData(true);
        }
      });
    } catch { /* ignore offline EventSource errors */ }
    return () => {
      es?.close();
    };
  }, [apisUrl, locale, section, loadSectionData]);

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

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      void loadSectionData();
      return;
    }
    const classified = classifySearchQuery(trimmed);
    setSection(classified.targetSection);
  };

  const renderContent = () => {
    if (section === 'verify') {
      return (
        <VerifyScreen
          initialProofRoot={verifyRoot}
          initialProofRecord={verifyRecord}
          locale={locale}
        />
      );
    }

    if (loading) {
      return (
        <div className="exp-card exp-card-pad">
          <p className="exp-text-muted" style={{ margin: 0 }}>{tExplorer('explorer.loading', locale)}</p>
        </div>
      );
    }

    if (error) {
      return (
        <SystemStatesScreen
          mode="error"
          errorMessage={error.message}
          errorFix={error.fix}
          locale={locale}
          onRetry={() => { void loadSectionData(); }}
        />
      );
    }

    switch (section) {
      case 'blocks':
        return (
          <BlocksScreen
            blocks={(data?.blocks ?? []) as Array<Record<string, unknown>>}
            selectedBlock={selectedBlock}
            onSelectBlock={setSelectedBlock}
            locale={locale}
          />
        );
      case 'transactions':
        return (
          <TransactionsScreen
            transactions={(data?.transactions ?? []) as Array<Record<string, unknown>>}
            bridgeMessages={(data?.bridgeMessages ?? []) as Array<Record<string, unknown>>}
            selectedTx={selectedTx}
            onSelectTx={setSelectedTx}
            fromBlock={txFromBlock}
            onFromBlockChange={setTxFromBlock}
            locale={locale}
          />
        );
      case 'records':
        return (
          <RecordsScreen
            collections={(data?.collections ?? []) as Array<{ name: string; privacyClass: string; count: number }>}
            items={(data?.items ?? []) as Array<Record<string, unknown>>}
            selectedCollection={selectedCollection}
            onSelectCollection={setSelectedCollection}
            selectedRecord={selectedRecord}
            onSelectRecord={setSelectedRecord}
            onOpenInVerify={(rec) => {
              setVerifyRoot(String(rec.commitment ?? ''));
              setVerifyRecord(rec.value === null ? '{}' : JSON.stringify(rec.value ?? {}));
              setSection('verify');
            }}
            locale={locale}
          />
        );
      case 'accounts':
        return (
          <AccountsScreen
            address={String(data?.address ?? query.trim())}
            roles={Array.isArray(data?.roles) ? (data.roles as string[]) : []}
            transactions={(data?.transactions ?? []) as Array<Record<string, unknown>>}
            locale={locale}
          />
        );
      case 'contracts':
        return (
          <ContractsScreen
            items={(data?.items ?? []) as Array<Record<string, unknown>>}
            selectedContract={selectedContract}
            onSelectContract={setSelectedContract}
            locale={locale}
          />
        );
      case 'validators':
        return (
          <ValidatorsScreen
            items={(data?.items ?? []) as Array<Record<string, unknown>>}
            selectedValidator={selectedValidator}
            onSelectValidator={setSelectedValidator}
            locale={locale}
          />
        );
      case 'governance':
        return (
          <GovernanceScreen
            items={(data?.items ?? []) as Array<Record<string, unknown>>}
            selectedProposal={selectedProposal}
            onSelectProposal={setSelectedProposal}
            locale={locale}
          />
        );
      case 'overview':
      default:
        return (
          <OverviewScreen
            stats={stats}
            recentBlocks={(data?.recentBlocks ?? []) as Array<Record<string, unknown>>}
            recentTransactions={(data?.recentTransactions ?? []) as Array<Record<string, unknown>>}
            deployments={(data?.deployments ?? []) as Array<Record<string, unknown>>}
            connected={Boolean(initialHealth?.ok)}
            liveBanner={liveBanner}
            locale={locale}
            onNavigate={setSection}
            onSelectBlock={(b) => { setSelectedBlock(b); setSection('blocks'); }}
            onSelectTx={(t) => { setSelectedTx(t); setSection('transactions'); }}
            onRefresh={() => { setLiveBanner(null); void loadSectionData(); }}
          />
        );
    }
  };

  return (
    <ExplorerShell
      section={section}
      onSelectSection={setSection}
      query={query}
      onQueryChange={setQuery}
      onSearchSubmit={handleSearchSubmit}
      themeMode={themeMode}
      onToggleTheme={() => setThemeMode((m) => (m === 'light' ? 'dark' : 'light'))}
      locale={locale}
      brandTitle={initialHostTheme?.brandName}
      networkLabel={chains.find((c) => c.id === selectedChain)?.label || initialHealth?.mode}
      connected={Boolean(initialHealth?.ok)}
      domain={initialHostTheme?.domain}
      chains={chains}
      selectedChain={selectedChain}
      onSelectChain={setSelectedChain}
    >
      {renderContent()}
    </ExplorerShell>
  );
}
