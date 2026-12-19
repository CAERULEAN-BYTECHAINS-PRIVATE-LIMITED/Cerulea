'use client';

import React, { useState } from 'react';
import { tDashboard } from '../../lib/i18n';
import { signInDashboard } from '../../lib/panels';
import { CeruleaLogoMark } from './SharedStates';

interface SignInScreenProps {
  subtitle?: string;
  themeMode: 'light' | 'dark';
  onToggleTheme: () => void;
  onAuthenticated: (accessToken: string) => void;
}

export default function SignInScreen({
  subtitle,
  themeMode,
  onToggleTheme,
  onAuthenticated,
}: SignInScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<{ message: string; fix: string } | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSigningIn(true);
    setAuthError(null);
    const res = await signInDashboard(email, password, totpCode);
    setSigningIn(false);
    if (!res.ok || !res.accessToken) {
      setAuthError(
        res.error ?? {
          message: 'Sign in failed.',
          fix: 'Verify email, password, and the six-digit authenticator code.',
        },
      );
      return;
    }
    onAuthenticated(res.accessToken);
  };

  return (
    <div className="dsh-signin-root">
      <header className="dsh-signin-header">
        <div className="dsh-brand">
          <CeruleaLogoMark />
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span className="dsh-brand-title">Cerulea</span>
            <span className="dsh-brand-sub">Operations Console</span>
          </div>
        </div>

        <button
          type="button"
          className="dsh-btn dsh-btn-icon"
          aria-label={`Toggle theme (${themeMode})`}
          title={`Toggle theme (${themeMode})`}
          onClick={onToggleTheme}
        >
          <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
            {themeMode === 'dark' ? 'light_mode' : 'dark_mode'}
          </span>
        </button>
      </header>

      <main className="dsh-signin-main">
        <section className="dsh-signin-card" aria-labelledby="dsh-signin-heading">
          <header style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <h1
              id="dsh-signin-heading"
              style={{ margin: 0, fontSize: 26, fontWeight: 700, lineHeight: '32px', letterSpacing: '-0.25px' }}
            >
              {tDashboard('dashboard.signIn.title')}
            </h1>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--on-surface-variant)' }}>
              {subtitle ?? tDashboard('dashboard.signIn.subtitle')}
            </p>
          </header>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <label className="dsh-field">
              <span className="dsh-label">{tDashboard('dashboard.signIn.email')}</span>
              <input
                className="dsh-input"
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="operator@cerulea.network"
              />
            </label>

            <label className="dsh-field">
              <span className="dsh-label">{tDashboard('dashboard.signIn.password')}</span>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <input
                  className="dsh-input"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  style={{ paddingRight: 42 }}
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((prev) => !prev)}
                  style={{
                    position: 'absolute',
                    right: 6,
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--on-surface-variant)',
                    cursor: 'pointer',
                    padding: 4,
                    display: 'inline-flex',
                  }}
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
            </label>

            <label className="dsh-field">
              <span className="dsh-label">{tDashboard('dashboard.signIn.totp')}</span>
              <input
                className="dsh-input font-mono tabular-nums"
                type="text"
                required
                inputMode="numeric"
                maxLength={6}
                autoComplete="one-time-code"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="000000"
              />
            </label>

            <div className="dsh-alert" role="note">
              <span className="material-symbols-outlined" style={{ color: 'var(--primary)', fontSize: 20 }} aria-hidden="true">
                memory
              </span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                <strong style={{ fontSize: 13 }}>In-memory session notice</strong>
                <span style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                  The session token is held strictly in memory and is never written to browser storage. Closing this tab ends the session immediately.
                </span>
              </div>
            </div>

            {authError && (
              <div className="dsh-alert dsh-alert-error" role="alert">
                <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">error</span>
                <div style={{ fontSize: 13 }}>
                  <strong>{authError.message}</strong> {authError.fix}
                </div>
              </div>
            )}

            <button
              type="submit"
              className="dsh-btn dsh-btn-primary"
              disabled={signingIn}
              style={{ width: '100%', padding: '10px 16px', fontSize: 14 }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">login</span>
              <span>{signingIn ? tDashboard('dashboard.signIn.signingIn') : tDashboard('dashboard.signIn.button')}</span>
            </button>
          </form>
        </section>
      </main>

      <footer className="dsh-signin-footer">
        <span>Cerulea Operations Console · DSH-003</span>
        <span className="font-mono">Live API Gate</span>
      </footer>
    </div>
  );
}
