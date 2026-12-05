'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { DASHBOARD_PANELS, fetchDashboardEndpoint, signInDashboard } from '../lib/panels';

type PanelDef = (typeof DASHBOARD_PANELS)[number];

let inMemoryAccessToken: string | undefined;

export default function PanelClient({ panel }: { panel: PanelDef }) {
  const [token, setToken] = useState<string | undefined>(inMemoryAccessToken);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; fix: string } | null>(null);
  const [data, setData] = useState<unknown>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [authError, setAuthError] = useState<{ message: string; fix: string } | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const loadPanel = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchDashboardEndpoint(panel.endpoint, token);
    if (!res.ok) {
      if (res.status === 401) {
        inMemoryAccessToken = undefined;
        setToken(undefined);
      }
      setError(res.error ?? { message: 'Failed to load panel.', fix: 'Click Read again.' });
      setData(null);
    } else {
      setData(res.data ?? null);
    }
    setLoading(false);
  }, [panel.endpoint, token]);

  useEffect(() => {
    loadPanel();
  }, [loadPanel]);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setSigningIn(true);
    setAuthError(null);
    const res = await signInDashboard(email, password, totpCode);
    setSigningIn(false);
    if (!res.ok || !res.accessToken) {
      setAuthError(res.error ?? { message: 'Sign in failed.', fix: 'Check your credentials and try again.' });
      return;
    }
    inMemoryAccessToken = res.accessToken;
    setToken(res.accessToken);
  };

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', maxWidth: 1080, margin: '0 auto', padding: '2rem 1rem' }}>
      <nav style={{ marginBottom: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Link href="/" style={{ color: '#004AAD', textDecoration: 'none', fontWeight: 600 }}>
          ← All 15 Dashboard Panels
        </Link>
        {token && (
          <button
            type="button"
            onClick={() => {
              inMemoryAccessToken = undefined;
              setToken(undefined);
            }}
            style={{
              padding: '0.35rem 0.75rem',
              borderRadius: 6,
              border: '1px solid #D8E2EE',
              background: '#FFFFFF',
              cursor: 'pointer',
            }}
          >
            Sign out
          </button>
        )}
      </nav>

      <h1 style={{ color: '#004AAD', marginBottom: '0.25rem' }}>{panel.label}</h1>
      <p style={{ color: '#475569', marginTop: 0 }}>{panel.summary}</p>

      {!token && panel.endpoint !== '/api/health' && (
        <section
          style={{
            padding: '1.25rem',
            border: '1px solid #D8E2EE',
            borderRadius: 8,
            background: '#F6F9FC',
            marginBottom: '1.5rem',
            maxWidth: 420,
          }}
        >
          <h2 style={{ marginTop: 0, fontSize: 18 }}>Sign in to Cerulea APIs</h2>
          <p style={{ fontSize: 13, color: '#475569' }}>
            Enter your account address, password and six-digit authenticator code.
          </p>
          <form onSubmit={handleSignIn} style={{ display: 'grid', gap: '0.75rem' }}>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address"
              style={{ padding: '0.5rem 0.75rem', border: '1px solid #D8E2EE', borderRadius: 6 }}
            />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              style={{ padding: '0.5rem 0.75rem', border: '1px solid #D8E2EE', borderRadius: 6 }}
            />
            <input
              type="text"
              required
              inputMode="numeric"
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              placeholder="Six-digit second factor code"
              style={{ padding: '0.5rem 0.75rem', border: '1px solid #D8E2EE', borderRadius: 6 }}
            />
            {authError && (
              <div style={{ fontSize: 13, color: '#991B1B' }}>
                <strong>{authError.message}</strong> {authError.fix}
              </div>
            )}
            <button
              type="submit"
              disabled={signingIn}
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
              {signingIn ? 'Signing in...' : 'Sign in'}
            </button>
          </form>
        </section>
      )}

      {loading ? (
        <div style={{ padding: '1rem', border: '1px solid #D8E2EE', borderRadius: 8, background: '#F6F9FC' }}>
          Loading {panel.label} from Cerulea APIs...
        </div>
      ) : error ? (
        <div style={{ padding: '1rem', border: '1px solid #DC2626', borderRadius: 8, background: '#FEF2F2', color: '#991B1B' }}>
          <strong>{error.message}</strong>
          <p style={{ margin: '0.25rem 0 0.75rem' }}>{error.fix}</p>
          <button
            type="button"
            onClick={loadPanel}
            style={{ padding: '0.4rem 0.8rem', borderRadius: 6, border: '1px solid #991B1B', background: '#FFFFFF', cursor: 'pointer' }}
          >
            Read again
          </button>
        </div>
      ) : (
        <div style={{ padding: '1rem', border: '1px solid #D8E2EE', borderRadius: 8, background: '#FFFFFF' }}>
          <div style={{ fontSize: 12, color: '#475569', marginBottom: '0.5rem' }}>
            Source: <code>{panel.endpoint}</code>
          </div>
          <pre style={{ margin: 0, fontSize: 12, color: '#0B1220', overflowX: 'auto' }}>
            {JSON.stringify(data, null, 2)}
          </pre>
        </div>
      )}
    </main>
  );
}
