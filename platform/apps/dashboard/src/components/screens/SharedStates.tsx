'use client';

import React from 'react';
import { tDashboard } from '../../lib/i18n';
import { statusTone } from './types';

export function CeruleaLogoMark() {
  return (
    <svg
      width="32"
      height="32"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      style={{ color: 'var(--primary)', flexShrink: 0 }}
    >
      <rect x="2" y="2" width="28" height="28" rx="8" stroke="currentColor" strokeWidth="2.5" />
      <circle cx="16" cy="16" r="6" stroke="currentColor" strokeWidth="2.5" />
      <path d="M16 4v4M16 24v4M4 16h4M24 16h4" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function StatusBadge({ status, label }: { status: unknown; label?: string }) {
  const tone = statusTone(status);
  const text = label ?? (status ? String(status) : '-');
  const cls =
    tone === 'success'
      ? 'dsh-badge dsh-badge-success'
      : tone === 'warning'
        ? 'dsh-badge dsh-badge-warning'
        : tone === 'error'
          ? 'dsh-badge dsh-badge-error'
          : tone === 'primary'
            ? 'dsh-badge dsh-badge-primary'
            : 'dsh-badge';
  return (
    <span className={cls}>
      <span className="dsh-dot" style={{ background: 'currentColor' }} aria-hidden="true" />
      <span>{text}</span>
    </span>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: string;
  tone?: 'primary' | 'success' | 'warning' | 'error';
}) {
  const iconColor =
    tone === 'success'
      ? 'var(--success-dark)'
      : tone === 'warning'
        ? 'var(--secondary-dark)'
        : tone === 'error'
          ? 'var(--error)'
          : 'var(--primary)';

  return (
    <article className="dsh-stat-card">
      <div className="dsh-stat-head">
        <span className="dsh-stat-label">{label}</span>
        <span className="material-symbols-outlined" style={{ fontSize: 18, color: iconColor }} aria-hidden="true">
          {icon}
        </span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
        <p className="dsh-stat-value tabular-nums">{value}</p>
        {hint && <p className="dsh-stat-hint">{hint}</p>}
      </div>
    </article>
  );
}

export function SectionCard({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="dsh-card">
      <div className="dsh-toolbar">
        <div style={{ minWidth: 0 }}>
          <h2
            style={{
              margin: 0,
              fontSize: 16,
              fontWeight: 600,
              lineHeight: '22px',
              color: 'var(--on-surface)',
            }}
          >
            {title}
          </h2>
          {subtitle && (
            <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--on-surface-variant)' }}>
              {subtitle}
            </p>
          )}
        </div>
        {action && <div style={{ flexShrink: 0 }}>{action}</div>}
      </div>
      {children}
    </section>
  );
}

export function DataTableFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="dsh-table-frame">
      <div className="dsh-table-scroll">{children}</div>
    </div>
  );
}

export function LoadingState({ message }: { message?: string }) {
  return (
    <div className="dsh-card" role="status" aria-live="polite" style={{ alignItems: 'center', padding: '40px 24px', textAlign: 'center' }}>
      <span className="material-symbols-outlined" style={{ fontSize: 28, color: 'var(--primary)' }} aria-hidden="true">
        progress_activity
      </span>
      <p style={{ margin: 0, fontSize: 14, color: 'var(--on-surface-variant)' }}>
        {message ?? tDashboard('dashboard.loading')}
      </p>
    </div>
  );
}

export function EmptyState({ message }: { message?: string }) {
  return (
    <div
      style={{
        padding: '28px 20px',
        border: '1px dashed var(--outline-variant)',
        borderRadius: 10,
        background: 'var(--surface-low)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 8,
        textAlign: 'center',
      }}
    >
      <span className="material-symbols-outlined" style={{ fontSize: 24, color: 'var(--on-surface-variant)' }} aria-hidden="true">
        inbox
      </span>
      <p style={{ margin: 0, fontSize: 14, color: 'var(--on-surface-variant)' }}>
        {message ?? tDashboard('dashboard.empty')}
      </p>
    </div>
  );
}

export function ErrorState({
  message,
  fix,
  onRetry,
}: {
  message: string;
  fix: string;
  onRetry: () => void;
}) {
  return (
    <div className="dsh-alert dsh-alert-error" role="alert">
      <span className="material-symbols-outlined" aria-hidden="true">error</span>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0, flex: 1 }}>
        <strong style={{ fontSize: 14 }}>{message}</strong>
        <span style={{ fontSize: 13 }}>{fix}</span>
        <div style={{ marginTop: 4 }}>
          <button type="button" className="dsh-btn dsh-btn-danger" onClick={onRetry}>
            <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">refresh</span>
            <span>{tDashboard('dashboard.retry')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function ActionNotice({ message, isError }: { message: string; isError?: boolean }) {
  return (
    <div className={isError ? 'dsh-alert dsh-alert-error' : 'dsh-alert dsh-alert-success'} role="status">
      <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
        {isError ? 'error' : 'check_circle'}
      </span>
      <span style={{ fontSize: 13, fontWeight: 500 }}>{message}</span>
    </div>
  );
}
