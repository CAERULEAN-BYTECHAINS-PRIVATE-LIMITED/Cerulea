'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { BrandMark, ThemeToggle } from './SharedStates';
import { PrimaryTopNav, ProfileMenu } from './StudioAppShell';
import { fetchJson } from './api';

const DAPP_TIERS = new Set(['public_dapps', 'private_dapps', 'custom_dapps', 'dapp', 'dapps']);
const GOVT_TIERS = new Set(['government', 'govt', 'sovereign', 'municipal', 'state', 'national']);

function canAccessDivision(
  divisionKey: 'dapps' | 'enterprise' | 'govt',
  tierId: string | null,
  subStatus: string | null,
  isOperator: boolean,
): boolean {
  if (isOperator || divisionKey === 'dapps') return true;
  if (!tierId) return false;
  const active = !subStatus || ['active', 'trialing'].includes(subStatus.toLowerCase());
  if (!active) return false;
  const normalized = tierId.toLowerCase();
  if (GOVT_TIERS.has(normalized) || normalized.includes('gov')) return true;
  if (divisionKey === 'enterprise') {
    return !DAPP_TIERS.has(normalized);
  }
  return false;
}

function StitchMasthead({ subtitle }: { subtitle: string }) {
  return (
    <header className="cs-public-header">
      <Link href="/" style={{ textDecoration: 'none' }}>
        <BrandMark subtitle={subtitle} />
      </Link>
      <PrimaryTopNav />
      <div className="cs-row">
        <ThemeToggle />
        <ProfileMenu />
      </div>
    </header>
  );
}

const DIVISIONS = [
  {
    key: 'dapps',
    path: '/dapps',
    href: '/studio?division=dapps',
    icon: 'public',
    iconBg: '#004AAD',
    iconColor: '#FFFFFF',
    pathColor: '#00357F',
    title: 'dApps',
    summary: 'Build user-facing decentralized apps, token workflows, and public smart contracts.',
    explainerTitle: 'What is a dApp?',
    explainerBody: 'An application whose logic and records live on a shared network so users verify outcomes without trusting a single server.',
    cta: 'Open dApps',
    btnClass: 'st-btn-blue',
  },
  {
    key: 'enterprise',
    path: '/enterprise',
    href: '/studio?division=enterprise',
    icon: 'domain',
    iconBg: '#EEC000',
    iconColor: '#231A00',
    pathColor: '#735C00',
    title: 'Enterprise',
    summary: 'Coordinate private consortium ledgers, partner workflows, and encrypted business records.',
    explainerTitle: 'What is a Consortium Ledger?',
    explainerBody: 'A private network shared only by approved partner organizations with role-based permissions and predictable settlement.',
    cta: 'Open Enterprise',
    btnClass: 'st-btn-gold',
  },
  {
    key: 'govt',
    path: '/govt',
    href: '/studio?division=govt',
    icon: 'account_balance',
    iconBg: '#30B700',
    iconColor: '#FFFFFF',
    pathColor: '#0C4300',
    title: 'Government',
    summary: 'Deploy sovereign public registries with audit trails, quorum thresholds, and citizen verification.',
    explainerTitle: 'What is Sovereign Posture?',
    explainerBody: 'Strict data residency, 67%-90% governance quorum rules, and tamper-evident audit logs for public-sector accountability.',
    cta: 'Open Government',
    btnClass: 'st-btn-green',
  },
] as const;

export function DivisionChooserScreen() {
  const { data: session } = useSession();
  const isOperator = Boolean(session?.accessToken && session?.user?.role === 'operator');
  const [tierId, setTierId] = useState<string | null>(null);
  const [subStatus, setSubStatus] = useState<string | null>(null);
  const [planLoaded, setPlanLoaded] = useState(false);

  useEffect(() => {
    if (!session?.accessToken) {
      setPlanLoaded(false);
      return;
    }
    let active = true;
    void (async () => {
      const res = await fetchJson<{ subscription?: { tierId?: string; status?: string } }>('/api/billing');
      if (!active) return;
      if (res.ok && res.data?.subscription?.tierId) {
        setTierId(res.data.subscription.tierId);
        setSubStatus(res.data.subscription.status ?? null);
      }
      setPlanLoaded(true);
    })();
    return () => {
      active = false;
    };
  }, [session?.accessToken]);

  return (
    <div className="st-page">
      <StitchMasthead subtitle="Application & Ledger Builder" />

      <main className="st-main">
        <section style={{ maxWidth: 672, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span className="st-eyebrow">Select Environment</span>
          <h1 className="st-display">Choose a Cerulea division to begin</h1>
          <p className="st-lead">
            Each division sets sensible network defaults, access controls, and compliance rules for a project. Every choice can be adjusted later in Step 1.
          </p>
        </section>

        <section aria-label="Divisions" className="st-grid-3">
          {DIVISIONS.map((div) => {
            const unlocked = !planLoaded || canAccessDivision(div.key, tierId, subStatus, isOperator);
            const targetHref = unlocked ? div.href : '/pricing';
            return (
              <article
                key={div.key}
                className="st-card"
                style={unlocked ? undefined : { opacity: 0.82 }}
                aria-disabled={!unlocked || undefined}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <span
                      className="st-icon-box"
                      style={{ background: unlocked ? div.iconBg : 'var(--surface-container)', color: unlocked ? div.iconColor : 'var(--on-surface-variant)' }}
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: 24 }} aria-hidden="true">
                        {unlocked ? div.icon : 'lock'}
                      </span>
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {!unlocked ? (
                        <span
                          className="st-path-pill"
                          style={{ background: 'var(--surface-container)', color: 'var(--on-surface-variant)', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          <span className="material-symbols-outlined" style={{ fontSize: 13 }} aria-hidden="true">lock</span>
                          Locked
                        </span>
                      ) : null}
                      <span className="st-path-pill" style={{ color: div.pathColor }}>
                        {div.path}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <h2 className="st-h2">{div.title}</h2>
                    <p style={{ fontSize: 14, lineHeight: '20px', color: 'var(--on-surface-variant)' }}>
                      {div.summary}
                    </p>
                  </div>

                  <div className="st-card-inner">
                    <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--on-surface)' }}>
                      {div.explainerTitle}
                    </span>
                    <p style={{ fontSize: 12, lineHeight: '18px', color: 'var(--on-surface-variant)' }}>
                      {div.explainerBody}
                    </p>
                  </div>
                </div>

                <footer className="st-card-footer">
                  <Link
                    href={targetHref}
                    className={unlocked ? `st-btn-full ${div.btnClass}` : 'st-btn-full st-btn-outline'}
                    title={unlocked ? undefined : `Upgrade your plan on Pricing to unlock ${div.title}`}
                  >
                    {!unlocked ? (
                      <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
                        lock
                      </span>
                    ) : null}
                    <span>{unlocked ? div.cta : `Upgrade for ${div.title}`}</span>
                    <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
                      arrow_forward
                    </span>
                  </Link>
                </footer>
              </article>
            );
          })}
        </section>

        <section className="st-helper-bar">
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
            <span className="material-symbols-outlined" style={{ fontSize: 20, color: 'var(--primary)', marginTop: 2 }} aria-hidden="true">
              help_outline
            </span>
            <p style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
              Not sure which division fits? Start with <strong style={{ color: 'var(--on-surface)' }}>dApps</strong> for open user apps or <strong style={{ color: 'var(--on-surface)' }}>Enterprise</strong> for private team networks.
            </p>
          </div>
          <Link href="/studio?step=1" style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)', textDecoration: 'none' }}>
            Jump to Studio Step 1
          </Link>
        </section>
      </main>
    </div>
  );
}
