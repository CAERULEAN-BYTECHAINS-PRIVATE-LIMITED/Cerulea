'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOut, useSession } from 'next-auth/react';
import { BrandMark, ThemeToggle } from './SharedStates';

export interface NavItem {
  label: string;
  href: string;
  icon: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const DASHBOARD_NAV_GROUPS: NavGroup[] = [
  {
    label: 'Workspace',
    items: [
      { label: 'Overview', href: '/dashboard', icon: 'dashboard' },
      { label: 'Projects', href: '/dashboard/projects', icon: 'folder' },
      { label: 'Networks', href: '/dashboard/networks', icon: 'hub' },
      { label: 'Nodes', href: '/dashboard/nodes', icon: 'dns' },
      { label: 'Validators', href: '/dashboard/validators', icon: 'verified_user' },
    ],
  },
  {
    label: 'Protocol',
    items: [
      { label: 'Consensus', href: '/dashboard/consensus', icon: 'how_to_vote' },
      { label: 'Governance', href: '/dashboard/governance', icon: 'gavel' },
      { label: 'Smart Contracts', href: '/dashboard/contracts', icon: 'contract' },
      { label: 'Workflows', href: '/dashboard/workflows', icon: 'account_tree' },
      { label: 'State Snapshots', href: '/dashboard/state', icon: 'history' },
      { label: 'Versions', href: '/dashboard/versions', icon: 'deployed_code_history' },
    ],
  },
  {
    label: 'Operations',
    items: [
      { label: 'Keys & Access', href: '/dashboard/keys', icon: 'key' },
      { label: 'Integrations', href: '/dashboard/integrations', icon: 'extension' },
      { label: 'Audit Logs', href: '/dashboard/audit', icon: 'receipt_long' },
      { label: 'Security', href: '/dashboard/security', icon: 'shield' },
      { label: 'Billing', href: '/dashboard/billing', icon: 'credit_card' },
      { label: 'Support', href: '/dashboard/support', icon: 'support_agent' },
      { label: 'Settings', href: '/dashboard/settings', icon: 'settings' },
    ],
  },
];

export const ADMIN_NAV_GROUPS: NavGroup[] = [
  {
    label: 'Control Host',
    items: [
      { label: 'Overview', href: '/admin', icon: 'monitoring' },
      { label: 'Users', href: '/admin/users', icon: 'group' },
      { label: 'Projects', href: '/admin/projects', icon: 'folder_managed' },
      { label: 'Deployments', href: '/admin/deployments', icon: 'rocket_launch' },
      { label: 'Blockchain Ops', href: '/admin/blockchain', icon: 'lan' },
      { label: 'Security', href: '/admin/security', icon: 'shield' },
      { label: 'Audit Logs', href: '/admin/audit', icon: 'policy' },
      { label: 'Billing', href: '/admin/billing', icon: 'payments' },
      { label: 'Support', href: '/admin/support', icon: 'support_agent' },
      { label: 'Limits', href: '/admin/limits', icon: 'tune' },
    ],
  },
];

function formatDivisionLabel(key: string): string {
  if (key === 'dapps') return 'dApps';
  if (key === 'enterprise') return 'Enterprise';
  if (key === 'govt') return 'Government';
  return key;
}

function getInitials(name?: string | null, email?: string | null): string {
  const src = (name || email || '').trim();
  if (!src) return '?';
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

export function ProfileMenu() {
  const { data: session, status } = useSession();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (status === 'loading') {
    return (
      <span className="cs-help" style={{ padding: '0 8px' }}>
        ...
      </span>
    );
  }

  const user = session?.accessToken ? session?.user : undefined;
  if (!user) {
    return (
      <Link href="/auth/login" className="cs-btn cs-btn-primary cs-btn-sm">
        Sign in
      </Link>
    );
  }

  const divisionEntries = Object.entries(user.divisionPlans ?? {}).filter(([, val]) => Boolean(val));
  const initials = getInitials(user.name, user.email);

  return (
    <div ref={rootRef} style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account profile menu"
        className="cs-btn cs-btn-sm"
        style={{ gap: 8, padding: '4px 10px 4px 4px', borderRadius: 9999 }}
      >
        <span
          aria-hidden="true"
          style={{
            width: 26,
            height: 26,
            borderRadius: 9999,
            background: 'var(--primary)',
            color: 'var(--on-primary)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 11,
            fontWeight: 700,
            flexShrink: 0,
          }}
        >
          {initials}
        </span>
        <span className="cs-truncate" style={{ maxWidth: 140, fontSize: 12, fontWeight: 600 }}>
          {user.name || user.email || '-'}
        </span>
        <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
          {open ? 'expand_less' : 'expand_more'}
        </span>
      </button>

      {open ? (
        <div
          role="menu"
          style={{
            position: 'absolute',
            right: 0,
            top: 'calc(100% + 8px)',
            width: 280,
            background: 'var(--surface-card)',
            border: '1px solid var(--outline-variant)',
            borderRadius: 12,
            boxShadow: '0 10px 30px rgba(0, 29, 50, 0.14)',
            padding: 12,
            zIndex: 60,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, paddingBottom: 8, borderBottom: '1px solid var(--outline-variant)' }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--on-surface)' }}>
              {user.name || '-'}
            </span>
            <span className="cs-truncate" style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
              {user.email || '-'}
            </span>
            <span style={{ fontSize: 11, color: 'var(--on-surface-variant)', textTransform: 'capitalize' }}>
              Role: {user.role || '-'}
            </span>
          </div>

          <div
            style={{
              background: 'var(--surface-low)',
              border: '1px solid var(--outline-variant)',
              borderRadius: 8,
              padding: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            <div className="cs-between">
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--on-surface-variant)' }}>CURRENT PLAN</span>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--primary)',
                  textTransform: 'uppercase',
                }}
              >
                {user.plan || '-'}
              </span>
            </div>
            {divisionEntries.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 2 }}>
                {divisionEntries.map(([divKey, tier]) => (
                  <div key={divKey} className="cs-between" style={{ fontSize: 11 }}>
                    <span style={{ color: 'var(--on-surface-variant)' }}>{formatDivisionLabel(divKey)}</span>
                    <span style={{ fontWeight: 600, color: 'var(--on-surface)' }}>{String(tier)}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Link href="/dashboard/settings" role="menuitem" className="cs-nav-item" onClick={() => setOpen(false)}>
              <span className="material-symbols-outlined">person</span>
              <span>Settings & Profile</span>
            </Link>
            <Link href="/dashboard/billing" role="menuitem" className="cs-nav-item" onClick={() => setOpen(false)}>
              <span className="material-symbols-outlined">credit_card</span>
              <span>Billing & Plans</span>
            </Link>
            <Link href="/dashboard/security" role="menuitem" className="cs-nav-item" onClick={() => setOpen(false)}>
              <span className="material-symbols-outlined">shield</span>
              <span>Security & 2FA</span>
            </Link>
            {user.role === 'operator' ? (
              <Link href="/admin" role="menuitem" className="cs-nav-item" onClick={() => setOpen(false)}>
                <span className="material-symbols-outlined">admin_panel_settings</span>
                <span>Control Host Admin</span>
              </Link>
            ) : null}
          </div>

          <div style={{ borderTop: '1px solid var(--outline-variant)', paddingTop: 8 }}>
            <button
              type="button"
              role="menuitem"
              className="cs-nav-item"
              style={{ width: '100%', background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--error)' }}
              onClick={() => void signOut({ callbackUrl: '/auth/login' })}
            >
              <span className="material-symbols-outlined">logout</span>
              <span>Sign out</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function PrimaryTopNav() {
  const pathname = usePathname() || '';
  const { data: session } = useSession();
  const isOperator = session?.accessToken && session?.user?.role === 'operator';
  return (
    <nav className="cs-public-nav" aria-label="Primary navigation">
      <Link href="/dashboard" className={`cs-public-link${pathname.startsWith('/dashboard') ? ' active' : ''}`}>
        Dashboard
      </Link>
      <Link href="/" className={`cs-public-link${pathname === '/' ? ' active' : ''}`}>
        Divisions
      </Link>
      <Link href="/studio" className={`cs-public-link${pathname.startsWith('/studio') ? ' active' : ''}`}>
        Studio
      </Link>
      <Link href="/pricing" className={`cs-public-link${pathname.startsWith('/pricing') ? ' active' : ''}`}>
        Pricing
      </Link>
      <Link href="/explorer" target="_blank" rel="noopener noreferrer" className={`cs-public-link${pathname.startsWith('/explorer') ? ' active' : ''}`}>
        Explorer
      </Link>
      {isOperator ? (
        <Link href="/admin" className={`cs-public-link${pathname.startsWith('/admin') ? ' active' : ''}`}>
          Admin
        </Link>
      ) : null}
    </nav>
  );
}

export function SidebarAppShell({
  subtitle,
  groups,
  topbarTitle,
  topbarActions,
  children,
}: {
  subtitle: string;
  groups: NavGroup[];
  topbarTitle?: string;
  topbarActions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname() || '';
  const { data: session, status } = useSession();

  useEffect(() => {
    if (status === 'unauthenticated' || (status === 'authenticated' && !session?.accessToken)) {
      if (typeof window !== 'undefined') {
        const next = `${window.location.pathname}${window.location.search || ''}`;
        window.location.replace(`/auth/login?next=${encodeURIComponent(next)}`);
      }
    }
  }, [status, session?.accessToken]);

  if (status === 'loading' || status === 'unauthenticated' || !session?.accessToken) {
    return (
      <div className="st-page" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span className="cs-help">
          {status === 'loading' ? 'Checking session...' : 'Redirecting to sign in...'}
        </span>
      </div>
    );
  }

  return (
    <div className="cs-shell">
      <aside className="cs-sidebar" aria-label="Workspace navigation">
        <Link href="/" className="cs-sidebar-header">
          <BrandMark subtitle={subtitle} />
        </Link>

        <nav style={{ flex: 1, paddingBottom: 16 }}>
          {groups.map((group) => (
            <div key={group.label} className="cs-nav-group">
              <div className="cs-nav-label">{group.label}</div>
              {group.items.map((item) => {
                const isRoot = item.href === '/dashboard' || item.href === '/admin';
                const active = isRoot
                  ? pathname === item.href
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`cs-nav-item${active ? ' active' : ''}`}
                  >
                    <span className="material-symbols-outlined">{item.icon}</span>
                    <span className="cs-truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div style={{ padding: '12px 14px', borderTop: '1px solid var(--outline-variant)' }}>
          <div className="cs-stack-sm">
            <Link href="/studio" className="cs-btn cs-btn-sm">
              <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
                design_services
              </span>
              <span>Open Studio</span>
            </Link>
            <Link href="/explorer" target="_blank" rel="noopener noreferrer" className="cs-btn cs-btn-sm">
              <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
                explore
              </span>
              <span>Explorer</span>
            </Link>
          </div>
        </div>
      </aside>

      <div className="cs-main">
        <header className="cs-topbar">
          <div className="cs-topbar-left" style={{ gap: 18 }}>
            {topbarTitle ? (
              <span style={{ fontWeight: 600, fontSize: 14, color: 'var(--on-surface)' }}>
                {topbarTitle}
              </span>
            ) : null}
            <PrimaryTopNav />
          </div>
          <div className="cs-topbar-right">
            {topbarActions}
            <ThemeToggle />
            <ProfileMenu />
          </div>
        </header>
        <main className="cs-content">{children}</main>
      </div>
    </div>
  );
}

export function PublicAppShell({
  subtitle = 'Blockchain Studio',
  children,
}: {
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="cs-public-shell">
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
      <main className="cs-content">{children}</main>
    </div>
  );
}
