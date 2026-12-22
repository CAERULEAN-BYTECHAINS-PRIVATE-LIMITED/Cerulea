'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { signIn } from 'next-auth/react';
import { useThemeToggle } from '@/app/providers';
import { fetchJson } from './api';

export function SignInScreen({
  mode = 'login',
  callbackUrl = '/dashboard',
}: {
  mode?: 'login' | 'register' | 'forgot' | 'reset';
  callbackUrl?: string;
}) {
  const { mode: themeMode, toggleTheme } = useThemeToggle();
  const [tab, setTab] = useState<'signin' | 'signup' | 'recover'>(
    mode === 'register' ? 'signup' : mode === 'forgot' || mode === 'reset' ? 'recover' : 'signin',
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [recoveryOrTotp, setRecoveryOrTotp] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [savedCodes, setSavedCodes] = useState(false);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await signIn('credentials', {
        redirect: false,
        email: email.trim().toLowerCase(),
        password,
        totpCode: totpCode.trim(),
        callbackUrl,
      });
      if (!res || res.error) {
        setError(res?.error || 'Sign-in failed. Verify email, password, and 6-digit authenticator code.');
      } else {
        window.location.assign(callbackUrl);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetchJson('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password,
          totpCode: totpCode.trim() || undefined,
        }),
      });
      if (!res.ok) {
        setError(res.error || 'Account registration failed.');
      } else {
        setNotice('Account created. Switch to Sign In with the authenticator code.');
        setTab('signin');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRecover(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetchJson('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          code: recoveryOrTotp.trim() || undefined,
        }),
      });
      if (!res.ok) {
        setError(res.error || 'Could not start password recovery.');
      } else {
        setNotice('If an account exists for that email, recovery instructions have been sent.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="st-page">
      <header className="st-header">
        <Link href="/" className="st-brand">
          <span className="st-brand-mark">C<span className="st-brand-dot" /></span>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span className="st-brand-name">Cerulea Studio</span>
            <span className="st-brand-sub">Account Access</span>
          </div>
        </Link>
        <div className="st-header-actions">
          <button type="button" className="st-header-btn" aria-pressed={themeMode === 'dark'} onClick={toggleTheme}>
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
              {themeMode === 'dark' ? 'light_mode' : 'dark_mode'}
            </span>
            <span>{themeMode === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
          </button>
        </div>
      </header>

      <main className="st-auth-wrap">
        <section className="st-auth-card">
          <header style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <h1 className="st-h2">Access Cerulea Studio</h1>
            <p style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
              Two-factor authentication is required for all Studio workspaces.
            </p>
          </header>

          <div role="tablist" aria-label="Authentication mode" className="st-tabs-3">
            <button type="button" role="tab" aria-selected={tab === 'signin'} className={`st-tab-btn${tab === 'signin' ? ' active' : ''}`} onClick={() => { setTab('signin'); setError(null); setNotice(null); }}>
              Sign In
            </button>
            <button type="button" role="tab" aria-selected={tab === 'signup'} className={`st-tab-btn${tab === 'signup' ? ' active' : ''}`} onClick={() => { setTab('signup'); setError(null); setNotice(null); }}>
              Sign Up (2FA)
            </button>
            <button type="button" role="tab" aria-selected={tab === 'recover'} className={`st-tab-btn${tab === 'recover' ? ' active' : ''}`} onClick={() => { setTab('recover'); setError(null); setNotice(null); }}>
              Recover
            </button>
          </div>

          {error ? (
            <div className="cs-alert cs-alert-error" role="alert">
              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>error</span>
              <span>{error}</span>
            </div>
          ) : null}

          {notice ? (
            <div className="cs-alert cs-alert-success">
              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>check_circle</span>
              <span>{notice}</span>
            </div>
          ) : null}

          {tab === 'signin' ? (
            <form onSubmit={handleSignIn} className="cs-stack-sm" style={{ gap: 14 }}>
              <div className="st-card-inner" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, padding: '8px 10px' }}>
                <span className="material-symbols-outlined" style={{ fontSize: 16, color: 'var(--primary)' }}>forward</span>
                <span className="font-mono cs-truncate" style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                  Redirect: {callbackUrl}
                </span>
              </div>

              <label className="cs-field">
                <span className="cs-label">Work Email</span>
                <input
                  type="email"
                  className="cs-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@organization.org"
                  required
                  autoComplete="email"
                />
              </label>

              <label className="cs-field">
                <span className="cs-label">Password</span>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    className="cs-input"
                    style={{ paddingRight: 40 }}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Reveal password'}
                    onClick={() => setShowPassword((v) => !v)}
                    style={{ position: 'absolute', right: 8, background: 'transparent', border: 'none', color: 'var(--on-surface-variant)', cursor: 'pointer', display: 'flex' }}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
                      {showPassword ? 'visibility_off' : 'visibility'}
                    </span>
                  </button>
                </div>
              </label>

              <label className="cs-field">
                <span className="cs-label">6-Digit Authenticator Code</span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  className="cs-input font-mono"
                  style={{ letterSpacing: '0.18em' }}
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="000 000"
                  required
                />
                <span className="cs-help">Open the authenticator app for the 6-digit code.</span>
              </label>

              <button type="submit" className="st-btn-full st-btn-blue" disabled={busy} style={{ marginTop: 4 }}>
                <span>{busy ? 'Signing in...' : 'Sign In to Studio'}</span>
                <span className="material-symbols-outlined" style={{ fontSize: 18 }}>arrow_forward</span>
              </button>
            </form>
          ) : null}

          {tab === 'signup' ? (
            <form onSubmit={handleSignUp} className="cs-stack-sm" style={{ gap: 14 }}>
              <label className="cs-field">
                <span className="cs-label">Full Name</span>
                <input type="text" className="cs-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" required />
              </label>

              <label className="cs-field">
                <span className="cs-label">Work Email</span>
                <input type="email" className="cs-input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@organization.org" required />
              </label>

              <label className="cs-field">
                <span className="cs-label">Password</span>
                <input type="password" className="cs-input" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="new-password" />
              </label>

              <div className="st-card-inner" style={{ gap: 8 }}>
                <div className="cs-between">
                  <span style={{ fontSize: 12, fontWeight: 600 }}>Mandatory 2FA Enrolment</span>
                  <span className="st-status-pill" style={{ background: 'var(--primary)', color: 'var(--on-primary)' }}>Required</span>
                </div>
                <p style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                  After submitting, the server issues a unique authenticator setup key and one-time recovery codes.
                </p>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                  <input type="checkbox" checked={savedCodes} onChange={(e) => setSavedCodes(e.target.checked)} style={{ marginTop: 2 }} />
                  <span>I understand two-factor enrolment is required before accessing Studio.</span>
                </label>
              </div>

              <button type="submit" className="st-btn-full st-btn-blue" disabled={busy || !savedCodes}>
                <span>{busy ? 'Creating account...' : 'Create Account & Enable 2FA'}</span>
              </button>
            </form>
          ) : null}

          {tab === 'recover' ? (
            <form onSubmit={handleRecover} className="cs-stack-sm" style={{ gap: 14 }}>
              <p style={{ fontSize: 13, color: 'var(--on-surface-variant)' }}>
                Enter the account email and either a 6-digit authenticator code or one saved recovery code to reset the password.
              </p>

              <label className="cs-field">
                <span className="cs-label">Account Email</span>
                <input type="email" className="cs-input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@organization.org" required />
              </label>

              <label className="cs-field">
                <span className="cs-label">Authenticator or Recovery Code</span>
                <input type="text" className="cs-input font-mono" value={recoveryOrTotp} onChange={(e) => setRecoveryOrTotp(e.target.value)} placeholder="000000 or CR-XXXX-XX" />
              </label>

              <button type="submit" className="st-btn-full st-btn-blue" disabled={busy}>
                <span>{busy ? 'Sending...' : 'Send Recovery Verification'}</span>
              </button>
            </form>
          ) : null}
        </section>
      </main>
    </div>
  );
}
