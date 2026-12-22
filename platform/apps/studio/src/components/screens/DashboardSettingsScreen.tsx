'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { signOut } from 'next-auth/react';
import { ErrorBanner, LoadingState } from './SharedStates';
import { fetchJson, formatDate } from './api';
import type { UserSessionInfo } from './types';

export function DashboardSettingsScreen() {
  const [profile, setProfile] = useState<UserSessionInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchJson<{ user?: UserSessionInfo; account?: UserSessionInfo } & UserSessionInfo>('/api/auth/me');
    if (!res.ok) {
      setError(res.error || 'Could not load profile.');
      setProfile(null);
    } else {
      setProfile(res.data?.account || res.data?.user || res.data || null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div style={{ maxWidth: 960, display: 'flex', flexDirection: 'column', gap: 24 }}>
      <h1 className="st-h1">Settings & My Profile</h1>

      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      {loading ? (
        <LoadingState />
      ) : (
        <>
          <section className="st-card" style={{ gap: 14 }}>
            <h2 className="st-title-lg">PROFILE</h2>
            <div className="st-grid-3" style={{ gap: 14 }}>
              <label className="cs-field">
                <span className="cs-label">Full Name</span>
                <input className="cs-input" value={profile?.name || '-'} readOnly />
              </label>
              <label className="cs-field">
                <span className="cs-label">Email Address</span>
                <input className="cs-input" value={profile?.email || '-'} readOnly />
              </label>
              <label className="cs-field">
                <span className="cs-label">Role</span>
                <input className="cs-input" value={profile?.role || '-'} readOnly />
              </label>
            </div>
          </section>

          <section className="st-card" style={{ gap: 14 }}>
            <div className="cs-between">
              <h2 className="st-title-lg">SECURITY & ACTIVE SESSIONS</h2>
              <span className="st-status-pill" style={{ background: '#145D00', color: '#FFFFFF' }}>
                {profile?.twoFactorEnabled ? '2FA Enforced' : '2FA Status'}
              </span>
            </div>
            <div className="st-card-inner" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 13 }}>Current Session | Last sign-in: {formatDate(profile?.lastSignInAt)}</span>
              <button
                type="button"
                style={{ background: 'transparent', border: 'none', color: 'var(--error)', fontWeight: 600, fontSize: 12, cursor: 'pointer' }}
                onClick={() => signOut({ callbackUrl: '/auth/login' })}
              >
                Close Session
              </button>
            </div>
          </section>

          <section style={{ padding: 24, borderRadius: 12, background: 'var(--error-container)', border: '1px solid var(--error)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
            <div>
              <h2 className="st-title-lg" style={{ fontSize: 16, color: 'var(--error)' }}>Sign Out</h2>
              <p style={{ fontSize: 12, color: 'var(--on-error-container)' }}>End the current browser session immediately.</p>
            </div>
            <button type="button" className="cs-btn cs-btn-danger" onClick={() => signOut({ callbackUrl: '/auth/login' })}>
              Sign Out
            </button>
          </section>
        </>
      )}
    </div>
  );
}
