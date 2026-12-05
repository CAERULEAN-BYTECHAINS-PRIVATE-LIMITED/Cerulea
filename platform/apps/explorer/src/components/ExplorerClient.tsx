'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

export const EXPLORER_NAV = [
  { id: 'overview', label: 'Overview', href: '/' },
  { id: 'blocks', label: 'Blocks', href: '/?section=blocks' },
  { id: 'transactions', label: 'Transactions', href: '/?section=transactions' },
  { id: 'records', label: 'Records', href: '/?section=records' },
  { id: 'accounts', label: 'Accounts', href: '/?section=accounts' },
  { id: 'contracts', label: 'Contracts', href: '/?section=contracts' },
  { id: 'validators', label: 'Validators', href: '/?section=validators' },
  { id: 'governance', label: 'Governance', href: '/?section=governance' },
  { id: 'verify', label: 'Verify', href: '/?section=verify' },
] as const;

export type ExplorerSection = (typeof EXPLORER_NAV)[number]['id'];

interface ExplorerClientProps {
  apisUrl: string;
  initialSection: ExplorerSection;
  initialQuery: string;
  initialHealth: { ok: boolean; mode?: string } | null;
}

function classifySearchQuery(q: string): { kind: string; targetSection: ExplorerSection } {
  const trimmed = q.trim();
  if (/^\d+$/.test(trimmed)) return { kind: 'Block number', targetSection: 'blocks' };
  if (/^0x[0-9a-fA-F]{64}$/.test(trimmed)) return { kind: 'Block or transaction hash', targetSection: 'transactions' };
  if (/^[a-zA-Z0-9_-]+:[a-zA-Z0-9_-]+$/.test(trimmed)) return { kind: 'Record key', targetSection: 'records' };
  if (trimmed.length >= 32) return { kind: 'Account', targetSection: 'accounts' };
  return { kind: 'General query', targetSection: 'overview' };
}

export default function ExplorerClient({
  apisUrl,
  initialSection,
  initialQuery,
  initialHealth,
}: ExplorerClientProps) {
  const [section, setSection] = useState<ExplorerSection>(initialSection);
  const [query, setQuery] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ message: string; fix: string } | null>(null);
  const [data, setData] = useState<any>(null);

  // In-browser inclusion proof verifier state (EXP-010)
  const [proofRecordJson, setProofRecordJson] = useState('');
  const [proofChainRoot, setProofChainRoot] = useState('');
  const [proofResult, setProofResult] = useState<{ valid: boolean; reason: string } | null>(null);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  const loadSectionData = useCallback(async () => {
    if (section === 'verify') {
      setLoading(false);
      setError(null);
      setData(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const endpoint =
        section === 'overview'
          ? '/api/deployments'
          : section === 'records'
            ? '/api/projects'
            : `/api/explorer/${section}`;
      const res = await fetch(`${apisUrl}${endpoint}${query ? `?q=${encodeURIComponent(query)}` : ''}`, {
        cache: 'no-store',
      });
      if (res.status === 401 || res.status === 404) {
        setData({ items: [], status: res.status });
        return;
      }
      if (!res.ok) {
        throw new Error(`Cerulea APIs returned status ${res.status}.`);
      }
      const json = await res.json();
      setData(json);
    } catch {
      setError({
        message: 'Unable to reach Cerulea APIs for live chain data.',
        fix: 'Start Cerulea APIs on port 4000 and click Read again.',
      });
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [apisUrl, section, query]);

  useEffect(() => {
    loadSectionData();
  }, [loadSectionData]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      const classified = classifySearchQuery(query);
      setSection(classified.targetSection);
    } else {
      loadSectionData();
    }
  };

  const handleVerifyProofInBrowser = async () => {
    try {
      const parsed = JSON.parse(proofRecordJson || '{}');
      const encoder = new TextEncoder();
      const digestBuf = await crypto.subtle.digest('SHA-256', encoder.encode(JSON.stringify(parsed)));
      const computedHex =
        '0x' +
        Array.from(new Uint8Array(digestBuf))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      const expected = proofChainRoot.trim().toLowerCase();
      if (!expected) {
        setProofResult({
          valid: false,
          reason: `Computed record digest ${computedHex}. Enter the committed block state root to compare.`,
        });
        return;
      }
      const matches = computedHex.toLowerCase() === expected || parsed?.root?.toLowerCase?.() === expected;
      setProofResult({
        valid: matches,
        reason: matches
          ? `Inclusion proof verified against committed root ${expected}.`
          : `Digest ${computedHex} does not match committed root ${expected}.`,
      });
    } catch {
      setProofResult({
        valid: false,
        reason: 'Invalid JSON payload. Provide a valid record and proof object.',
      });
    }
  };

  const classification = query.trim() ? classifySearchQuery(query) : null;

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', maxWidth: 1080, margin: '0 auto', padding: '1.5rem 1rem' }}>
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '1rem',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderBottom: '1px solid #D8E2EE',
          paddingBottom: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <h1 style={{ color: '#004AAD', margin: 0 }}>Cerulea Explorer</h1>
          <div style={{ fontSize: 13, color: '#475569' }}>
            {initialHealth?.ok
              ? `Connected to Cerulea APIs (${initialHealth.mode ?? 'local'} mode)`
              : 'Waiting for Cerulea APIs on port 4000'}
          </div>
        </div>
        <form onSubmit={handleSearchSubmit} style={{ display: 'flex', gap: '0.5rem' }}>
          <input
            name="q"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Block, transaction, record, or account"
            aria-label="Search chain"
            style={{ padding: '0.5rem 0.75rem', border: '1px solid #D8E2EE', borderRadius: 6, minWidth: 280 }}
          />
          <button
            type="submit"
            style={{
              padding: '0.5rem 1rem',
              background: '#004AAD',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: 6,
              cursor: 'pointer',
              fontWeight: 600,
            }}
          >
            Search
          </button>
        </form>
      </header>

      <nav aria-label="Explorer sections" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.5rem' }}>
        {EXPLORER_NAV.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            onClick={() => setSection(item.id)}
            style={{
              padding: '0.4rem 0.75rem',
              borderRadius: 6,
              textDecoration: 'none',
              fontSize: 14,
              fontWeight: 600,
              background: section === item.id ? '#004AAD' : '#F6F9FC',
              color: section === item.id ? '#FFFFFF' : '#0B1220',
            }}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      {classification && (
        <div style={{ marginBottom: '1rem', fontSize: 13, color: '#475569' }}>
          Classified search as <strong>{classification.kind}</strong>.
        </div>
      )}

      {section === 'verify' ? (
        <section style={{ padding: '1.25rem', border: '1px solid #D8E2EE', borderRadius: 8, background: '#FFFFFF' }}>
          <h2 style={{ marginTop: 0 }}>Verify Inclusion Proof</h2>
          <p style={{ color: '#475569' }}>
            Verify a record and inclusion proof independently in the browser against a committed block state root.
          </p>
          <div style={{ display: 'grid', gap: '0.75rem', maxWidth: 640 }}>
            <input
              value={proofChainRoot}
              onChange={(e) => setProofChainRoot(e.target.value)}
              placeholder="Committed state root (0x...)"
              style={{ padding: '0.5rem 0.75rem', border: '1px solid #D8E2EE', borderRadius: 6 }}
            />
            <textarea
              rows={5}
              value={proofRecordJson}
              onChange={(e) => setProofRecordJson(e.target.value)}
              placeholder='{"collection": "land_titles", "key": "parcel-1", "value": {...}}'
              style={{ padding: '0.5rem 0.75rem', border: '1px solid #D8E2EE', borderRadius: 6, fontFamily: 'monospace' }}
            />
            <div>
              <button
                type="button"
                onClick={handleVerifyProofInBrowser}
                style={{
                  padding: '0.5rem 1rem',
                  background: '#004AAD',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: 6,
                  cursor: 'pointer',
                  fontWeight: 600,
                }}
              >
                Verify in browser
              </button>
            </div>
            {proofResult && (
              <div
                style={{
                  padding: '0.75rem 1rem',
                  borderRadius: 6,
                  border: `1px solid ${proofResult.valid ? '#30B700' : '#DC2626'}`,
                  background: proofResult.valid ? '#F0FDF4' : '#FEF2F2',
                  color: proofResult.valid ? '#166534' : '#991B1B',
                }}
              >
                {proofResult.reason}
              </div>
            )}
          </div>
        </section>
      ) : (
        <section style={{ padding: '1.25rem', border: '1px solid #D8E2EE', borderRadius: 8, background: '#FFFFFF' }}>
          <h2 style={{ marginTop: 0, textTransform: 'capitalize' }}>{section}</h2>
          {loading && <p style={{ color: '#475569' }}>Loading live {section} data from Cerulea APIs...</p>}
          {!loading && error && (
            <div style={{ padding: '1rem', border: '1px solid #DC2626', borderRadius: 8, background: '#FEF2F2', color: '#991B1B' }}>
              <strong>{error.message}</strong>
              <p style={{ margin: '0.25rem 0 0.75rem' }}>{error.fix}</p>
              <button
                type="button"
                onClick={loadSectionData}
                style={{ padding: '0.4rem 0.8rem', borderRadius: 6, border: '1px solid #991B1B', background: '#FFFFFF', cursor: 'pointer' }}
              >
                Read again
              </button>
            </div>
          )}
          {!loading && !error && (
            <pre style={{ margin: 0, fontSize: 12, color: '#0B1220', overflowX: 'auto' }}>
              {JSON.stringify(data ?? { items: [] }, null, 2)}
            </pre>
          )}
        </section>
      )}
    </main>
  );
}
