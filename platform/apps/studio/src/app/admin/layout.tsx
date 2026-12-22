import React from 'react';
import Link from 'next/link';

const ADMIN_LINKS = [
  { label: 'Overview', href: '/admin' },
  { label: 'Users', href: '/admin/users' },
  { label: 'Projects', href: '/admin/projects' },
  { label: 'Deployments & Chain Ops', href: '/admin/deployments' },
  { label: 'Security & Audit', href: '/admin/audit' },
  { label: 'Billing, Support & Limits', href: '/admin/support' },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      data-theme="dark"
      className="dark"
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        background: '#001525',
        color: '#CDE5FF',
      }}
    >
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 30,
          height: 64,
          background: '#001D32',
          borderBottom: '1px solid #434653',
          padding: '0 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Link href="/admin" className="st-brand" style={{ color: '#CDE5FF' }}>
            <span className="st-brand-mark">C</span>
            <span className="st-brand-name" style={{ color: '#CDE5FF' }}>Cerulea Control-Host</span>
          </Link>
          <span className="st-status-pill" style={{ background: '#735C00', color: '#FFD435' }}>
            Operator Mode
          </span>
        </div>

        <Link href="/dashboard" className="st-header-btn" style={{ background: '#002238', borderColor: '#434653', color: '#CDE5FF' }}>
          Exit to Dashboard
        </Link>
      </header>

      <div style={{ flex: 1, display: 'flex' }}>
        <aside
          style={{
            width: 252,
            flexShrink: 0,
            background: '#001D32',
            borderRight: '1px solid #434653',
            padding: 14,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            position: 'sticky',
            top: 64,
            height: 'calc(100vh - 64px)',
          }}
        >
          <nav aria-label="Control-Host Admin" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {ADMIN_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="cs-nav-item"
                style={{ color: '#CDE5FF' }}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div
            style={{
              padding: 12,
              borderRadius: 8,
              background: '#002238',
              border: '1px solid #434653',
            }}
          >
            <span style={{ fontSize: 11, fontWeight: 600, color: '#FFDD77', display: 'block', marginBottom: 4 }}>
              Operator Boundary
            </span>
            <p style={{ fontSize: 12, color: '#C3C6D5', margin: 0 }}>
              Metadata and telemetry only. Tenant private payloads remain encrypted.
            </p>
          </div>
        </aside>

        <main style={{ flex: 1, minWidth: 0, padding: 28, maxWidth: 1440 }}>
          {children}
        </main>
      </div>
    </div>
  );
}
