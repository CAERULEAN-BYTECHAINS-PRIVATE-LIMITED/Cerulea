'use client';

import React from 'react';
import { useThemeToggle } from '@/app/providers';

export function BrandMark({ subtitle }: { subtitle?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <div className="cs-brand-icon" aria-hidden="true">
        <span className="material-symbols-outlined" style={{ fontSize: 20 }}>
          hub
        </span>
      </div>
      <div>
        <div className="cs-brand-title">Cerulea Studio</div>
        {subtitle ? <div className="cs-brand-sub">{subtitle}</div> : null}
      </div>
    </div>
  );
}

export function ThemeToggle() {
  const { mode, toggleTheme } = useThemeToggle();
  return (
    <button
      type="button"
      className="cs-btn cs-btn-sm"
      onClick={toggleTheme}
      aria-label={`Switch to ${mode === 'light' ? 'dark' : 'light'} theme`}
    >
      <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
        {mode === 'light' ? 'dark_mode' : 'light_mode'}
      </span>
      <span>{mode === 'light' ? 'Light' : 'Dark'}</span>
    </button>
  );
}

export function StatusBadge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'primary' | 'success' | 'warning' | 'error';
}) {
  return <span className={`cs-badge cs-badge-${tone}`}>{label}</span>;
}

export function statusTone(status?: string | null): 'neutral' | 'primary' | 'success' | 'warning' | 'error' {
  const s = (status || '').toLowerCase();
  if (['active', 'healthy', 'online', 'live', 'deployed', 'finalized', 'verified', 'passed', 'ok', 'connected'].includes(s)) {
    return 'success';
  }
  if (['pending', 'running', 'queued', 'syncing', 'draft', 'in_review', 'degraded', 'warning'].includes(s)) {
    return 'warning';
  }
  if (['failed', 'error', 'offline', 'revoked', 'suspended', 'rejected', 'closed'].includes(s)) {
    return 'error';
  }
  if (['ready', 'published', 'approved', 'open'].includes(s)) {
    return 'primary';
  }
  return 'neutral';
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="cs-page-header">
      <div style={{ minWidth: 0 }}>
        <h1 className="cs-page-title">{title}</h1>
        {subtitle ? <p className="cs-page-subtitle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="cs-actions">{actions}</div> : null}
    </div>
  );
}

export function KpiCard({
  label,
  value,
  meta,
  icon,
}: {
  label: string;
  value: string | number;
  meta?: string;
  icon?: string;
}) {
  return (
    <div className="cs-kpi-card">
      <div className="cs-kpi-top">
        <span className="cs-kpi-label">{label}</span>
        {icon ? (
          <span className="material-symbols-outlined" style={{ fontSize: 18, color: 'var(--primary)' }}>
            {icon}
          </span>
        ) : null}
      </div>
      <div className="cs-kpi-value">{value}</div>
      {meta ? <div className="cs-kpi-meta">{meta}</div> : null}
    </div>
  );
}

export function LoadingState({ message = 'Loading live data...' }: { message?: string }) {
  return (
    <div className="cs-empty">
      <span className="material-symbols-outlined" style={{ fontSize: 28, color: 'var(--primary)' }}>
        progress_activity
      </span>
      <div className="cs-empty-title">{message}</div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  icon = 'inbox',
  action,
}: {
  title: string;
  description?: string;
  icon?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="cs-empty">
      <span className="material-symbols-outlined" style={{ fontSize: 30, color: 'var(--on-surface-variant)' }}>
        {icon}
      </span>
      <div className="cs-empty-title">{title}</div>
      {description ? <p style={{ maxWidth: 460, fontSize: 13 }}>{description}</p> : null}
      {action ? <div style={{ marginTop: 6 }}>{action}</div> : null}
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="cs-alert cs-alert-error" role="alert" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
          error
        </span>
        <span>{message}</span>
      </div>
      {onRetry ? (
        <button type="button" className="cs-btn cs-btn-sm" onClick={onRetry}>
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="cs-modal-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="cs-modal">
        <div className="cs-between" style={{ marginBottom: 14 }}>
          <h2 className="cs-section-title">{title}</h2>
          <button type="button" className="cs-icon-btn" onClick={onClose} aria-label="Close modal">
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
              close
            </span>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
