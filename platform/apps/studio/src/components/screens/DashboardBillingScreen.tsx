'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { EmptyState, ErrorBanner, LoadingState, Modal, StatusBadge, statusTone } from './SharedStates';
import { extractArray, fetchJson, formatDate } from './api';
import type { SubscriptionInfo } from './types';

interface AddOnItem {
  id: string;
  name?: string;
  title?: string;
  description?: string;
  priceUsd?: number;
  monthlyPriceUsd?: number;
  monthlyFeeUsd?: number;
  interval?: string;
  billing?: string;
  category?: string;
  division?: string;
  eligibleTiers?: string[];
}

interface InvoiceItem {
  id: string;
  amountUsd?: number;
  amountCents?: number;
  currency?: string;
  status?: string;
  createdAt?: string;
  issuedAt?: string;
  description?: string;
}

interface PaymentMethodItem {
  id: string;
  brand?: string;
  last4?: string;
  expMonth?: number;
  expYear?: number;
  isDefault?: boolean;
}

interface UsageMetrics {
  projects?: number;
  seats?: number;
  accessKeys?: number;
  storageMb?: number;
  storageGb?: number;
  transactions?: number;
  requests?: number;
  validators?: number;
}

interface PlanLimits {
  projects?: number;
  seats?: number;
  accessKeys?: number;
  storageGb?: number;
  transactionsPerMonth?: number;
  validators?: number;
  auditRetentionDays?: number;
  aiAnswersPerMonth?: number;
}

interface BillingPayload {
  workspaceId?: string | null;
  subscription?: (SubscriptionInfo & { cancelAtPeriodEnd?: boolean; tierId?: string }) | null;
  usage?: UsageMetrics | null;
  limits?: PlanLimits | null;
  invoices?: InvoiceItem[];
  addOns?: AddOnItem[];
}

const TAX_ID_TYPES = [
  'US EIN (Employer Identification Number)',
  'EU VAT',
  'UK VAT',
  'CA BN',
  'AU ABN',
  'IN GST',
  'SG UEN',
  'JP Corporate Number',
];

export function DashboardBillingScreen() {
  const [data, setData] = useState<BillingPayload | null>(null);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodItem[]>([]);
  const [taxIdType, setTaxIdType] = useState(TAX_ID_TYPES[0]);
  const [taxIdValue, setTaxIdValue] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [docModal, setDocModal] = useState<{ id: string; content: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [sumRes, pmRes] = await Promise.all([
      fetchJson<BillingPayload>('/api/billing'),
      fetchJson<unknown>('/api/billing?action=payment-methods'),
    ]);
    if (!sumRes.ok) {
      setError(sumRes.error || 'Could not load billing status.');
      setData(null);
    } else {
      setData(sumRes.data);
    }
    if (pmRes.ok) {
      setPaymentMethods(extractArray<PaymentMethodItem>(pmRes.data, ['paymentMethods', 'items', 'data']));
    } else {
      setPaymentMethods([]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSubscriptionAction(action: 'cancel' | 'resume') {
    if (!data?.workspaceId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await fetchJson('/api/billing', {
      method: 'POST',
      body: JSON.stringify({ action, payload: { workspaceId: data.workspaceId } }),
    });
    setBusy(false);
    setConfirmCancel(false);
    if (!res.ok) {
      setError(res.error || `Could not ${action} subscription.`);
      return;
    }
    setNotice(action === 'cancel' ? 'Subscription cancellation scheduled.' : 'Subscription resumed.');
    await load();
  }

  async function handleViewInvoice(id: string) {
    setError(null);
    const res = await fetchJson<unknown>(`/api/billing?action=invoice-document&id=${encodeURIComponent(id)}`);
    if (!res.ok) {
      setError(res.error || 'Could not retrieve invoice document.');
      return;
    }
    setDocModal({ id, content: JSON.stringify(res.data, null, 2) });
  }

  const sub = data?.subscription || null;
  const invoices = data?.invoices || [];
  const allAddOns = data?.addOns || [];
  const activeTierId = (sub?.tierId || sub?.planId || '').toLowerCase();
  const addOns = activeTierId
    ? allAddOns.filter((addon) => {
        if (Array.isArray(addon.eligibleTiers) && addon.eligibleTiers.length > 0) {
          return addon.eligibleTiers.some((t) => t.toLowerCase() === activeTierId);
        }
        return false;
      })
    : [];
  const isCancelPending = Boolean(sub?.cancelAtPeriodEnd);
  const planTitle = sub ? sub.planName || sub.planId || sub.tierId || '-' : '-';
  const rateDisplay =
    sub && typeof sub.priceUsd === 'number'
      ? `$${sub.priceUsd.toFixed(2)}${sub.interval ? `/${sub.interval}` : ''}`
      : '-';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <header className="cs-between" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div>
          <span className="st-eyebrow">BILLING & SUBSCRIPTIONS</span>
          <h1 className="st-h1">Billing & Invoices</h1>
        </div>
        <div className="cs-row">
          {data?.workspaceId ? (
            <span className="font-mono cs-help" style={{ padding: '4px 10px', background: 'var(--surface-low)', border: '1px solid var(--outline-variant)', borderRadius: 9999 }}>
              WS: {data.workspaceId}
            </span>
          ) : null}
          <button type="button" className="st-btn-outline" onClick={() => void load()}>
            Refresh
          </button>
          <Link href="/pricing" className="st-btn-primary">
            Change Plan
          </Link>
        </div>
      </header>

      {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}
      {notice ? (
        <div className="cs-alert cs-alert-success">
          <span className="material-symbols-outlined" style={{ fontSize: 18 }}>check_circle</span>
          <span>{notice}</span>
        </div>
      ) : null}

      <section className="st-grid-4" aria-label="Billing summary">
        <div className="st-card" style={{ padding: 18, gap: 6 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Current Plan</span>
          <span className="st-h2" style={{ fontSize: 20 }}>{planTitle}</span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 6 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Billing Rate</span>
          <span className="st-h2 tabular-nums" style={{ fontSize: 20 }}>{rateDisplay}</span>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 6 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Status</span>
          <div>
            {sub?.status ? (
              <StatusBadge label={sub.status} tone={statusTone(sub.status)} />
            ) : (
              <span className="st-h2" style={{ fontSize: 20 }}>-</span>
            )}
          </div>
        </div>
        <div className="st-card" style={{ padding: 18, gap: 6 }}>
          <span className="cs-help" style={{ fontWeight: 600 }}>Valid Through</span>
          <span className="st-h2 tabular-nums" style={{ fontSize: 18 }}>
            {formatDate(sub?.currentPeriodEnd)}
          </span>
        </div>
      </section>

      <section className="st-card" style={{ gap: 14 }} aria-label="Live plan usage">
        <div className="cs-between">
          <div>
            <h2 className="st-title-lg" style={{ fontSize: 16 }}>Live Plan Usage & Quotas</h2>
            <p className="cs-help">Measured in real time from Cerulea APIs against your {planTitle} plan.</p>
          </div>
        </div>
        {data?.usage && data?.limits ? (
          <div className="st-grid-3" style={{ gap: 12 }}>
            {([
              { label: 'Projects', used: data.usage.projects ?? 0, limit: data.limits.projects, unit: '' },
              { label: 'Seats', used: data.usage.seats ?? 0, limit: data.limits.seats, unit: '' },
              { label: 'Access Keys', used: data.usage.accessKeys ?? 0, limit: data.limits.accessKeys, unit: '' },
              { label: 'Storage', used: data.usage.storageMb ?? 0, limit: typeof data.limits.storageGb === 'number' && data.limits.storageGb >= 0 ? data.limits.storageGb * 1024 : data.limits.storageGb, unit: ' MB' },
              { label: 'Transactions / mo', used: data.usage.transactions ?? 0, limit: data.limits.transactionsPerMonth, unit: '' },
              { label: 'Validators', used: data.usage.validators ?? 0, limit: data.limits.validators, unit: '' },
            ]).map((item) => {
              const unlimited = typeof item.limit !== 'number' || item.limit < 0;
              const pct = !unlimited && item.limit! > 0 ? Math.min(100, Math.round((item.used / item.limit!) * 100)) : 0;
              const remaining = !unlimited ? Math.max(0, Number((item.limit! - item.used).toFixed(2))) : null;
              const isHigh = !unlimited && pct >= 90;
              return (
                <div key={item.label} className="st-card-inner" style={{ padding: 14, gap: 6 }}>
                  <div className="cs-between">
                    <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--on-surface)' }}>{item.label}</span>
                    <span className="cs-help font-mono tabular-nums" style={{ fontSize: 11 }}>
                      {unlimited ? 'Unlimited' : `${pct}% used`}
                    </span>
                  </div>
                  <div className="font-mono tabular-nums" style={{ fontSize: 14, fontWeight: 700 }}>
                    {item.used.toLocaleString()}{item.unit} / {unlimited ? 'Unlimited' : `${item.limit!.toLocaleString()}${item.unit}`}
                  </div>
                  {!unlimited ? (
                    <>
                      <div style={{ height: 6, borderRadius: 9999, background: 'var(--surface-container)', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${pct}%`, background: isHigh ? 'var(--error, #b3261e)' : 'var(--primary)' }} />
                      </div>
                      <span className="cs-help tabular-nums" style={{ fontSize: 11 }}>
                        {remaining!.toLocaleString()}{item.unit} remaining
                      </span>
                    </>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="cs-help">Usage metrics are unavailable until a workspace subscription is loaded.</p>
        )}
      </section>

      {loading ? (
        <LoadingState />
      ) : (
        <>
          <section className="st-grid-12" style={{ gap: 18 }}>
            <article className="st-card st-col-8" style={{ gap: 16 }}>
              <div className="cs-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <h2 className="st-title-lg" style={{ fontSize: 16 }}>Subscription Details</h2>
                  <p className="cs-help">Active plan entitlements, renewal window, and lifecycle controls.</p>
                </div>
                {sub ? (
                  isCancelPending ? (
                    <button
                      type="button"
                      className="st-btn-primary"
                      disabled={busy}
                      onClick={() => void handleSubscriptionAction('resume')}
                    >
                      {busy ? 'Updating...' : 'Resume Subscription'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="st-btn-outline"
                      style={{ color: 'var(--error)', borderColor: 'var(--error)' }}
                      disabled={busy}
                      onClick={() => setConfirmCancel(true)}
                    >
                      Cancel Plan
                    </button>
                  )
                ) : (
                  <Link href="/pricing" className="st-btn-primary">Select a Plan</Link>
                )}
              </div>

              <div className="cs-kv-list">
                <div className="cs-kv-row">
                  <span className="cs-kv-key">Plan Identifier</span>
                  <span className="cs-kv-val font-mono">{sub?.planId || sub?.tierId || '-'}</span>
                </div>
                <div className="cs-kv-row">
                  <span className="cs-kv-key">Billing Interval</span>
                  <span className="cs-kv-val" style={{ textTransform: 'capitalize' }}>{sub?.interval || '-'}</span>
                </div>
                <div className="cs-kv-row">
                  <span className="cs-kv-key">Period Start</span>
                  <span className="cs-kv-val tabular-nums">{formatDate(sub?.currentPeriodStart)}</span>
                </div>
                <div className="cs-kv-row">
                  <span className="cs-kv-key">Period End</span>
                  <span className="cs-kv-val tabular-nums">{formatDate(sub?.currentPeriodEnd)}</span>
                </div>
                <div className="cs-kv-row">
                  <span className="cs-kv-key">Renewal State</span>
                  <span className="cs-kv-val">
                    {sub ? (isCancelPending ? 'Cancels at period end' : 'Auto-renew active') : '-'}
                  </span>
                </div>
              </div>
            </article>

            <aside className="st-col-4" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <section className="st-card" style={{ gap: 10 }}>
                <h2 className="st-title-lg" style={{ fontSize: 16 }}>Payment Methods</h2>
                {paymentMethods.length === 0 ? (
                  <p className="cs-help">No saved payment methods returned for this workspace.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {paymentMethods.map((pm) => (
                      <div key={pm.id} className="st-card-inner" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span className="font-mono" style={{ fontSize: 12, fontWeight: 600 }}>
                          {pm.brand ? pm.brand.toUpperCase() : 'CARD'} •••• {pm.last4 || '----'}
                        </span>
                        <span className="cs-help tabular-nums">
                          {pm.expMonth && pm.expYear ? `${String(pm.expMonth).padStart(2, '0')}/${String(pm.expYear).slice(-2)}` : '-'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="st-card" style={{ gap: 10 }}>
                <h2 className="st-title-lg" style={{ fontSize: 16 }}>Tax Profile (8 Types)</h2>
                <label className="cs-field">
                  <span className="cs-label">Tax ID Type</span>
                  <select aria-label="Tax ID type" className="cs-select" value={taxIdType} onChange={(e) => setTaxIdType(e.target.value)}>
                    {TAX_ID_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
                <label className="cs-field">
                  <span className="cs-label">Registration Number</span>
                  <input
                    className="cs-input font-mono"
                    value={taxIdValue}
                    onChange={(e) => setTaxIdValue(e.target.value)}
                    placeholder="Enter tax identifier"
                  />
                </label>
              </section>
            </aside>
          </section>

          <section className="st-card" style={{ gap: 14 }}>
            <div className="cs-between">
              <div>
                <h2 className="st-title-lg" style={{ fontSize: 16 }}>Available Add-ons</h2>
                <p className="cs-help">
                  {activeTierId
                    ? `Add-ons eligible for your ${planTitle} plan.`
                    : 'Select a plan to view eligible add-ons.'}
                </p>
              </div>
              <span className="cs-help tabular-nums">
                {activeTierId ? `${addOns.length} eligible for ${planTitle}` : '0 eligible'}
              </span>
            </div>
            {addOns.length === 0 ? (
              <EmptyState
                icon="extension"
                title={activeTierId ? 'No add-ons for this plan' : 'No active plan'}
                description={
                  activeTierId
                    ? `Your ${planTitle} plan has no separate add-ons listed in Cerulea APIs. Upgrade in Pricing to unlock additional capacity.`
                    : 'Choose a plan in Pricing to see add-ons available for your workspace.'
                }
              />
            ) : (
              <div className="st-grid-3" style={{ gap: 14 }}>
                {addOns.map((addon) => {
                  const price = addon.priceUsd ?? addon.monthlyPriceUsd;
                  const cycle = addon.interval ?? addon.billing;
                  return (
                    <article key={addon.id} className="st-card-inner" style={{ gap: 8, padding: 16 }}>
                      <div className="cs-between" style={{ gap: 8 }}>
                        <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--on-surface)' }}>
                          {addon.name || addon.title || addon.id}
                        </span>
                        {addon.category ? (
                          <span className="cs-help" style={{ textTransform: 'capitalize' }}>{addon.category}</span>
                        ) : null}
                      </div>
                      {addon.description ? (
                        <p style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>{addon.description}</p>
                      ) : null}
                      <div className="cs-between" style={{ marginTop: 4 }}>
                        <span className="font-mono tabular-nums" style={{ fontSize: 14, fontWeight: 700, color: 'var(--primary)' }}>
                          {typeof price === 'number' ? `$${price.toFixed(2)}${cycle ? `/${cycle}` : ''}` : '-'}
                          {addon.monthlyFeeUsd ? ` + $${addon.monthlyFeeUsd}/mo` : ''}
                        </span>
                        <Link href="/pricing" style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)', textDecoration: 'none' }}>
                          View in Pricing
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="st-card" style={{ gap: 14 }}>
            <div className="cs-between">
              <div>
                <h2 className="st-title-lg" style={{ fontSize: 16 }}>Invoices & Billing History</h2>
                <p className="cs-help">Authenticated invoice records issued for this workspace.</p>
              </div>
              <span className="cs-help tabular-nums">{invoices.length} records</span>
            </div>
            {invoices.length === 0 ? (
              <EmptyState icon="receipt_long" title="No invoices yet" description="Invoices appear after checkout or metered billing cycles." />
            ) : (
              <div className="cs-table-wrap">
                <table className="cs-table">
                  <thead>
                    <tr>
                      <th>Invoice ID</th>
                      <th>Issued</th>
                      <th>Description</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Document</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((inv) => {
                      const amt =
                        typeof inv.amountUsd === 'number'
                          ? inv.amountUsd
                          : typeof inv.amountCents === 'number'
                          ? inv.amountCents / 100
                          : undefined;
                      return (
                        <tr key={inv.id}>
                          <td className="font-mono">{inv.id}</td>
                          <td className="tabular-nums">{formatDate(inv.createdAt || inv.issuedAt)}</td>
                          <td>{inv.description || '-'}</td>
                          <td className="font-mono tabular-nums">
                            {amt !== undefined ? `$${amt.toFixed(2)}` : '-'}
                          </td>
                          <td><StatusBadge label={inv.status || '-'} tone={statusTone(inv.status)} /></td>
                          <td>
                            <button
                              type="button"
                              className="st-btn-outline"
                              style={{ padding: '4px 10px', fontSize: 12 }}
                              onClick={() => void handleViewInvoice(inv.id)}
                            >
                              View
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {confirmCancel ? (
        <Modal title="Cancel Subscription" onClose={() => setConfirmCancel(false)}>
          <div className="cs-stack-sm" style={{ gap: 14 }}>
            <p style={{ fontSize: 13, color: 'var(--on-surface-variant)' }}>
              Cancellation takes effect at the end of the current billing period. Your existing records remain readable and exportable.
            </p>
            <div className="cs-row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="st-btn-outline" onClick={() => setConfirmCancel(false)}>Keep Plan</button>
              <button
                type="button"
                className="cs-btn cs-btn-danger"
                disabled={busy}
                onClick={() => void handleSubscriptionAction('cancel')}
              >
                {busy ? 'Cancelling...' : 'Confirm Cancellation'}
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      {docModal ? (
        <Modal title={`Invoice ${docModal.id}`} onClose={() => setDocModal(null)}>
          <div className="cs-stack-sm">
            <pre className="st-card-inner font-mono" style={{ fontSize: 12, maxHeight: 360, overflow: 'auto', margin: 0 }}>
              {docModal.content}
            </pre>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="st-btn-primary" onClick={() => setDocModal(null)}>Close</button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
