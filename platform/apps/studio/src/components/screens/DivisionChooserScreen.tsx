'use client';

import React from 'react';
import Link from 'next/link';
import { BrandMark, ThemeToggle } from './SharedStates';
import { PrimaryTopNav, ProfileMenu } from './StudioAppShell';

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
          {DIVISIONS.map((div) => (
            <article key={div.key} className="st-card">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <span
                    className="st-icon-box"
                    style={{ background: div.iconBg, color: div.iconColor }}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 24 }} aria-hidden="true">
                      {div.icon}
                    </span>
                  </span>
                  <span className="st-path-pill" style={{ color: div.pathColor }}>
                    {div.path}
                  </span>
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
                <Link href={div.href} className={`st-btn-full ${div.btnClass}`}>
                  <span>{div.cta}</span>
                  <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
                    arrow_forward
                  </span>
                </Link>
              </footer>
            </article>
          ))}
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
