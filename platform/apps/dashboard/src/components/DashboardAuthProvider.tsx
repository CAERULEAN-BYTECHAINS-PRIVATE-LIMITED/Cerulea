'use client';

import React, { createContext, useContext, useState } from 'react';
import { CERULEA_THEMES, type CeruleaThemeMode } from '../../../../packages/ui-tokens/src/index';
import { tDashboard } from '../lib/i18n';
import { signInDashboard } from '../lib/panels';

interface DashboardAuthContextValue {
  token: string | undefined;
  themeMode: CeruleaThemeMode;
  toggleTheme: () => void;
  setToken: (token: string | undefined) => void;
  signOut: () => void;
}

let inMemoryAccessToken: string | undefined;

const DashboardAuthContext = createContext<DashboardAuthContextValue | null>(null);

export function DashboardAuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setTokenState] = useState<string | undefined>(inMemoryAccessToken);
  const [themeMode, setThemeMode] = useState<CeruleaThemeMode>('light');

  const setToken = (next: string | undefined) => {
    inMemoryAccessToken = next;
    setTokenState(next);
  };

  const signOut = () => {
    setToken(undefined);
  };

  const toggleTheme = () => {
    setThemeMode((m) => (m === 'light' ? 'dark' : 'light'));
  };

  return (
    <DashboardAuthContext.Provider value={{ token, themeMode, toggleTheme, setToken, signOut }}>
      {children}
    </DashboardAuthContext.Provider>
  );
}

export function useDashboardAuth(): DashboardAuthContextValue {
  const ctx = useContext(DashboardAuthContext);
  if (!ctx) {
    throw new Error('useDashboardAuth must be used within DashboardAuthProvider');
  }
  return ctx;
}

export function DashboardSignInView({ subtitle }: { subtitle?: string }) {
  const { themeMode, toggleTheme, setToken } = useDashboardAuth();
  const tokens = CERULEA_THEMES[themeMode];

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [authError, setAuthError] = useState<{ message: string; fix: string } | null>(null);
  const [signingIn, setSigningIn] = useState(false);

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
    setToken(res.accessToken);
  };

  return (
    <div style={{ minHeight: '100vh', background: tokens.background, color: tokens.textPrimary }}>
      <header style={{ borderBottom: `1px solid ${tokens.border}`, background: tokens.surface }}>
        <div
          style={{
            maxWidth: 1440,
            margin: '0 auto',
            padding: '1.1rem clamp(1.25rem, 3vw, 2.5rem)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div>
            <h1 style={{ color: tokens.accent, margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>
              {tDashboard('dashboard.title')}
            </h1>
            <p style={{ color: tokens.textSecondary, margin: '0.2rem 0 0', fontSize: 13 }}>
              {subtitle ?? tDashboard('dashboard.subtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            style={{
              padding: '0.45rem 0.85rem',
              borderRadius: 6,
              border: `1px solid ${tokens.border}`,
              background: tokens.background,
              color: tokens.textPrimary,
              cursor: 'pointer',
              fontSize: 13,
            }}
          >
            {tDashboard('dashboard.theme.toggle')} ({themeMode})
          </button>
        </div>
      </header>

      <main style={{ maxWidth: 1440, margin: '0 auto', padding: '3rem clamp(1.25rem, 3vw, 2.5rem)', display: 'flex', justifyContent: 'center' }}>
        <section
          style={{
            width: '100%',
            maxWidth: 440,
            padding: '1.75rem',
            border: `1px solid ${tokens.border}`,
            borderRadius: 12,
            background: tokens.surface,
          }}
        >
          <h2 style={{ marginTop: 0, fontSize: 20, color: tokens.textPrimary }}>{tDashboard('dashboard.signIn.title')}</h2>
          <p style={{ fontSize: 14, color: tokens.textSecondary, marginBottom: '1.25rem' }}>
            {tDashboard('dashboard.signIn.subtitle')}
          </p>
          <form onSubmit={handleSignIn} style={{ display: 'grid', gap: '0.85rem' }}>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={tDashboard('dashboard.signIn.email')}
              style={{ padding: '0.65rem 0.8rem', border: `1px solid ${tokens.border}`, borderRadius: 8, background: tokens.background, color: tokens.textPrimary, fontSize: 14 }}
            />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={tDashboard('dashboard.signIn.password')}
              style={{ padding: '0.65rem 0.8rem', border: `1px solid ${tokens.border}`, borderRadius: 8, background: tokens.background, color: tokens.textPrimary, fontSize: 14 }}
            />
            <input
              type="text"
              required
              inputMode="numeric"
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              placeholder={tDashboard('dashboard.signIn.totp')}
              style={{ padding: '0.65rem 0.8rem', border: `1px solid ${tokens.border}`, borderRadius: 8, background: tokens.background, color: tokens.textPrimary, fontSize: 14 }}
            />
            {authError && (
              <div style={{ fontSize: 13, color: '#DC2626' }}>
                <strong>{authError.message}</strong> {authError.fix}
              </div>
            )}
            <button
              type="submit"
              disabled={signingIn}
              style={{
                padding: '0.7rem 1rem',
                background: tokens.accent,
                color: '#FFFFFF',
                border: 'none',
                borderRadius: 8,
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: 14,
              }}
            >
              {signingIn ? tDashboard('dashboard.signIn.signingIn') : tDashboard('dashboard.signIn.button')}
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
