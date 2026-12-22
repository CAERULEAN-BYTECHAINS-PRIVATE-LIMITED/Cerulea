import { nanoid } from 'nanoid';
import type { ApisStore } from '../db/store.js';
import type { Division } from '../db/store.js';

export interface TierDefinition {
  id: string;
  name: string;
  division: Division;
  priceUsd: number;
  interval: 'month' | 'once';
  limits: {
    validators: number;
    seats: number; // -1 = unlimited
    projects: number; // -1 = unlimited
    storageGb: number;
    transactionsPerMonth: number; // -1 = metered
    auditRetentionDays: number; // -1 = unlimited
    accessKeys: number;
    aiAnswersPerMonth: number;
  };
  features: string[];
  rtoMinutes: number;
  rpoMinutes: number;
}

export interface AddOnDefinition {
  id: string;
  name: string;
  division: Division | 'dapps_pay_per_use';
  priceUsd: number;
  interval: 'month' | 'once' | 'per_use';
  /** Optional recurring monthly fee billed alongside a one-time setup fee (Appendix C). */
  monthlyFeeUsd?: number;
  eligibleTiers: string[];
  maxQuantity: number;
  grantKey: string;
  unitValue: number;
}

/** Metered overage pricing rules for Enterprise & Government tiers (API-053, API-062). */
export const METERED_OVERAGE_RATES = {
  /** USD per 1,000 transactions above included quota (or all transactions on metered plans). */
  transactionsPerThousandUsd: 0.25,
  /** USD per 10,000 generated API requests on metered plans. */
  requestsPerTenThousandUsd: 0.5,
} as const;

/** Computes metered transaction & request overage invoice lines. */
export function computeMeteredOverageLines(params: {
  tierId: string;
  transactions: number;
  requests: number;
}): Array<{ itemId: string; name: string; quantity: number; unitPriceUsd: number }> {
  const tier = CATALOGUE_TIERS.find((t) => t.id === params.tierId);
  if (!tier) return [];
  const lines: Array<{ itemId: string; name: string; quantity: number; unitPriceUsd: number }> = [];
  if (tier.limits.transactionsPerMonth === -1 && params.transactions > 0) {
    const blocks = Math.ceil(params.transactions / 1000);
    lines.push({
      itemId: 'metered_transactions',
      name: 'Metered transactions (per 1,000)',
      quantity: blocks,
      unitPriceUsd: METERED_OVERAGE_RATES.transactionsPerThousandUsd,
    });
  } else if (tier.limits.transactionsPerMonth > 0 && params.transactions > tier.limits.transactionsPerMonth) {
    const overageBlocks = Math.ceil((params.transactions - tier.limits.transactionsPerMonth) / 1000);
    lines.push({
      itemId: 'overage_transactions',
      name: 'Transaction overage (per 1,000)',
      quantity: overageBlocks,
      unitPriceUsd: METERED_OVERAGE_RATES.transactionsPerThousandUsd,
    });
  }
  if (tier.limits.transactionsPerMonth === -1 && params.requests > 0) {
    const reqBlocks = Math.ceil(params.requests / 10_000);
    lines.push({
      itemId: 'metered_requests',
      name: 'Metered requests (per 10,000)',
      quantity: reqBlocks,
      unitPriceUsd: METERED_OVERAGE_RATES.requestsPerTenThousandUsd,
    });
  }
  return lines;
}

/**
 * The 7 priced tiers of Appendix C (API-052, API-055).
 */
export const CATALOGUE_TIERS: TierDefinition[] = [
  {
    id: 'public_dapps',
    name: 'Public Dapps',
    division: 'dapps',
    priceUsd: 40,
    interval: 'month',
    limits: { validators: 7, seats: 2, projects: 1, storageGb: 30, transactionsPerMonth: 100_000, auditRetentionDays: 30, accessKeys: 1, aiAnswersPerMonth: 200 },
    features: ['public_chain'],
    rtoMinutes: 240,
    rpoMinutes: 60,
  },
  {
    id: 'private_dapps',
    name: 'Private Dapps',
    division: 'dapps',
    priceUsd: 30,
    interval: 'month',
    limits: { validators: 3, seats: 2, projects: 3, storageGb: 15, transactionsPerMonth: 50_000, auditRetentionDays: 30, accessKeys: 1, aiAnswersPerMonth: 300 },
    features: ['private_chain', 'contract_export'],
    rtoMinutes: 240,
    rpoMinutes: 60,
  },
  {
    id: 'private_dapps_pro',
    name: 'Private Dapps Pro',
    division: 'dapps',
    priceUsd: 60,
    interval: 'month',
    limits: { validators: 6, seats: 2, projects: 10, storageGb: 40, transactionsPerMonth: 100_000, auditRetentionDays: 90, accessKeys: 2, aiAnswersPerMonth: 1500 },
    features: ['private_chain', 'contract_export', 'advanced_modules', 'agentic_cerulea_ai'],
    rtoMinutes: 120,
    rpoMinutes: 30,
  },
  {
    id: 'sme',
    name: 'SME',
    division: 'enterprise',
    priceUsd: 6000,
    interval: 'once',
    limits: { validators: 3, seats: 5, projects: -1, storageGb: 100, transactionsPerMonth: -1, auditRetentionDays: 30, accessKeys: 1, aiAnswersPerMonth: 1000 },
    features: ['private_chain', 'basic_roles'],
    rtoMinutes: 60,
    rpoMinutes: 15,
  },
  {
    id: 'growth',
    name: 'Growth',
    division: 'enterprise',
    priceUsd: 18000,
    interval: 'once',
    limits: { validators: 7, seats: 25, projects: -1, storageGb: 250, transactionsPerMonth: -1, auditRetentionDays: 365, accessKeys: 3, aiAnswersPerMonth: 3000 },
    features: ['private_chain', 'dedicated_cloud', 'rbac', 'sso', 'advanced_modules', 'agentic_cerulea_ai'],
    rtoMinutes: 30,
    rpoMinutes: 5,
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    division: 'enterprise',
    priceUsd: 30000,
    interval: 'once',
    limits: { validators: 15, seats: -1, projects: -1, storageGb: 1000, transactionsPerMonth: -1, auditRetentionDays: -1, accessKeys: 10, aiAnswersPerMonth: 10000 },
    features: ['private_chain', 'on_prem', 'air_gap', 'white_label', 'enterprise_modules', 'private_cerulea_ai', 'premium_support', 'legal_audit', 'agentic_cerulea_ai'],
    rtoMinutes: 15,
    rpoMinutes: 1,
  },
  {
    id: 'government',
    name: 'Government',
    division: 'govt',
    priceUsd: 12000,
    interval: 'once',
    limits: { validators: 5, seats: 10, projects: -1, storageGb: 200, transactionsPerMonth: -1, auditRetentionDays: 3650, accessKeys: 5, aiAnswersPerMonth: 10000 },
    features: ['private_chain', 'sovereign_deployment', 'sovereign_backup', 'citizen_id', 'transparency_portal', 'public_records', 'grievance', 'multi_department', 'legal_audit', 'rbac', 'advanced_modules', 'enterprise_modules', 'agentic_cerulea_ai'],
    rtoMinutes: 15,
    rpoMinutes: 1,
  },
];

export function getTierRecoveryTargets(tierId?: string, division?: string): { tierId: string; rtoMinutes: number; rpoMinutes: number } {
  const found =
    (tierId ? CATALOGUE_TIERS.find((t) => t.id === tierId) : undefined) ??
    (division ? CATALOGUE_TIERS.find((t) => t.division === division) : undefined) ??
    CATALOGUE_TIERS[0];
  return {
    tierId: found.id,
    rtoMinutes: found.rtoMinutes,
    rpoMinutes: found.rpoMinutes,
  };
}

/**
 * The 35 add-ons + 1 pay-per-use action of Appendix C (API-055).
 */
export const CATALOGUE_ADDONS: AddOnDefinition[] = [
  // Dapps (8)
  { id: 'dapps_validator_1', name: '+1 validator', division: 'dapps', priceUsd: 10, interval: 'month', eligibleTiers: ['private_dapps'], maxQuantity: 1, grantKey: 'validators', unitValue: 1 },
  { id: 'dapps_validators_pro', name: 'Additional validators', division: 'dapps', priceUsd: 10, interval: 'month', eligibleTiers: ['private_dapps_pro'], maxQuantity: 3, grantKey: 'validators', unitValue: 1 },
  { id: 'dapps_storage_10gb', name: '+10 GB storage', division: 'dapps', priceUsd: 3, interval: 'month', eligibleTiers: ['private_dapps', 'private_dapps_pro'], maxQuantity: 20, grantKey: 'storageGb', unitValue: 10 },
  { id: 'dapps_dedicated_read', name: 'Dedicated node for reads', division: 'dapps', priceUsd: 12, interval: 'month', eligibleTiers: ['private_dapps'], maxQuantity: 1, grantKey: 'dedicatedReadNode', unitValue: 1 },
  { id: 'dapps_custom_domain', name: 'Custom domain for the application', division: 'dapps', priceUsd: 35, interval: 'once', eligibleTiers: ['private_dapps', 'private_dapps_pro'], maxQuantity: 1, grantKey: 'customDomain', unitValue: 1 },
  { id: 'dapps_branded_explorer', name: 'Branded block explorer', division: 'dapps', priceUsd: 40, interval: 'once', monthlyFeeUsd: 7, eligibleTiers: ['private_dapps', 'private_dapps_pro'], maxQuantity: 1, grantKey: 'brandedExplorer', unitValue: 1 },
  { id: 'dapps_access_key', name: 'Additional access key', division: 'dapps', priceUsd: 15, interval: 'month', eligibleTiers: ['private_dapps', 'private_dapps_pro'], maxQuantity: 20, grantKey: 'accessKeys', unitValue: 1 },
  { id: 'dapps_seat', name: 'Additional Studio seat', division: 'dapps', priceUsd: 10, interval: 'month', eligibleTiers: ['public_dapps', 'private_dapps', 'private_dapps_pro'], maxQuantity: 50, grantKey: 'seats', unitValue: 1 },
  // Enterprise (17)
  { id: 'ent_validator', name: '+1 validator', division: 'enterprise', priceUsd: 100, interval: 'month', eligibleTiers: ['sme', 'growth', 'enterprise'], maxQuantity: 20, grantKey: 'validators', unitValue: 1 },
  { id: 'ent_seats_5', name: '+5 seats', division: 'enterprise', priceUsd: 125, interval: 'month', eligibleTiers: ['sme', 'growth', 'enterprise'], maxQuantity: 20, grantKey: 'seats', unitValue: 5 },
  { id: 'ent_storage_50gb', name: '+50 GB storage', division: 'enterprise', priceUsd: 60, interval: 'month', eligibleTiers: ['sme', 'growth', 'enterprise'], maxQuantity: 20, grantKey: 'storageGb', unitValue: 50 },
  { id: 'ent_dedicated_read', name: 'Dedicated node for reads', division: 'enterprise', priceUsd: 180, interval: 'month', eligibleTiers: ['sme', 'growth', 'enterprise'], maxQuantity: 5, grantKey: 'dedicatedReadNode', unitValue: 1 },
  { id: 'ent_staging_env', name: 'Staging environment', division: 'enterprise', priceUsd: 250, interval: 'month', eligibleTiers: ['growth', 'enterprise'], maxQuantity: 3, grantKey: 'environments', unitValue: 1 },
  { id: 'ent_access_key', name: 'Additional access key', division: 'enterprise', priceUsd: 40, interval: 'month', eligibleTiers: ['sme', 'growth', 'enterprise'], maxQuantity: 50, grantKey: 'accessKeys', unitValue: 1 },
  { id: 'ent_managed_ops', name: 'Managed operations engineer', division: 'enterprise', priceUsd: 600, interval: 'month', eligibleTiers: ['sme', 'growth', 'enterprise'], maxQuantity: 5, grantKey: 'managedOps', unitValue: 1 },
  { id: 'ent_sso', name: 'Single sign-on', division: 'enterprise', priceUsd: 150, interval: 'month', eligibleTiers: ['sme', 'growth'], maxQuantity: 1, grantKey: 'sso', unitValue: 1 },
  { id: 'ent_white_label', name: 'White label', division: 'enterprise', priceUsd: 180, interval: 'month', eligibleTiers: ['sme', 'growth'], maxQuantity: 1, grantKey: 'whiteLabel', unitValue: 1 },
  { id: 'ent_audit_retention', name: 'Extended audit retention', division: 'enterprise', priceUsd: 75, interval: 'month', eligibleTiers: ['sme', 'growth'], maxQuantity: 5, grantKey: 'auditRetentionDays', unitValue: 365 },
  { id: 'ent_custom_integration', name: 'Custom integration slot', division: 'enterprise', priceUsd: 220, interval: 'month', eligibleTiers: ['growth', 'enterprise'], maxQuantity: 10, grantKey: 'customIntegrations', unitValue: 1 },
  { id: 'ent_premium_support', name: 'Premium support', division: 'enterprise', priceUsd: 500, interval: 'month', eligibleTiers: ['sme', 'growth'], maxQuantity: 1, grantKey: 'premiumSupport', unitValue: 1 },
  { id: 'ent_compliance_pack', name: 'Compliance evidence pack', division: 'enterprise', priceUsd: 450, interval: 'month', eligibleTiers: ['sme', 'growth', 'enterprise'], maxQuantity: 1, grantKey: 'compliancePack', unitValue: 1 },
  { id: 'ent_private_ai', name: 'Private Cerulea AI', division: 'enterprise', priceUsd: 600, interval: 'month', eligibleTiers: ['sme', 'growth', 'enterprise'], maxQuantity: 1, grantKey: 'privateCeruleaAi', unitValue: 1 },
  { id: 'ent_analytics', name: 'Chain analytics dashboard', division: 'enterprise', priceUsd: 200, interval: 'month', eligibleTiers: ['sme', 'growth', 'enterprise'], maxQuantity: 1, grantKey: 'chainAnalytics', unitValue: 1 },
  { id: 'ent_audit_credits', name: 'Contract audit credits', division: 'enterprise', priceUsd: 350, interval: 'month', eligibleTiers: ['sme', 'growth', 'enterprise'], maxQuantity: 20, grantKey: 'auditCredits', unitValue: 1 },
  { id: 'ent_sla_9999', name: '99.99 percent service level', division: 'enterprise', priceUsd: 500, interval: 'month', eligibleTiers: ['enterprise'], maxQuantity: 1, grantKey: 'sla9999', unitValue: 1 },
  // Government (10)
  { id: 'gov_department', name: '+1 department workspace', division: 'govt', priceUsd: 180, interval: 'month', eligibleTiers: ['government'], maxQuantity: 20, grantKey: 'departments', unitValue: 1 },
  { id: 'gov_seats_10', name: '+10 officer seats', division: 'govt', priceUsd: 100, interval: 'month', eligibleTiers: ['government'], maxQuantity: 20, grantKey: 'seats', unitValue: 10 },
  { id: 'gov_storage_100gb', name: '+100 GB records storage', division: 'govt', priceUsd: 120, interval: 'month', eligibleTiers: ['government'], maxQuantity: 20, grantKey: 'storageGb', unitValue: 100 },
  { id: 'gov_validator', name: '+1 validator', division: 'govt', priceUsd: 120, interval: 'month', eligibleTiers: ['government'], maxQuantity: 20, grantKey: 'validators', unitValue: 1 },
  { id: 'gov_transparency_node', name: 'Transparency node', division: 'govt', priceUsd: 150, interval: 'month', eligibleTiers: ['government'], maxQuantity: 10, grantKey: 'transparencyNodes', unitValue: 1 },
  { id: 'gov_connector', name: 'Inter-department connector', division: 'govt', priceUsd: 180, interval: 'month', eligibleTiers: ['government'], maxQuantity: 20, grantKey: 'connectors', unitValue: 1 },
  { id: 'gov_legal_retention', name: 'Legal audit retention', division: 'govt', priceUsd: 120, interval: 'month', eligibleTiers: ['government'], maxQuantity: 5, grantKey: 'auditRetentionDays', unitValue: 365 },
  { id: 'gov_citizen_id', name: 'Citizen identity verification pack', division: 'govt', priceUsd: 250, interval: 'month', eligibleTiers: ['government'], maxQuantity: 50, grantKey: 'citizenIdVolume', unitValue: 10000 },
  { id: 'gov_esign', name: 'Electronic signature', division: 'govt', priceUsd: 300, interval: 'month', eligibleTiers: ['government'], maxQuantity: 1, grantKey: 'electronicSignature', unitValue: 1 },
  { id: 'gov_reporting', name: 'Regulatory reporting', division: 'govt', priceUsd: 350, interval: 'month', eligibleTiers: ['government'], maxQuantity: 1, grantKey: 'regulatoryReporting', unitValue: 1 },
  // Pay-per-use (1)
  { id: 'dapps_chain_export', name: 'Chain data export', division: 'dapps_pay_per_use', priceUsd: 10, interval: 'per_use', eligibleTiers: ['private_dapps', 'private_dapps_pro'], maxQuantity: 9999, grantKey: 'chainDataExport', unitValue: 1 },
];

export const SUPPORTED_TAX_ID_TYPES = [
  'eu_vat',
  'in_gst',
  'gb_vat',
  'us_ein',
  'au_abn',
  'sg_gst',
  'ca_bn',
  'jp_cn',
] as const;

export type TaxIdType = (typeof SUPPORTED_TAX_ID_TYPES)[number];

export interface BillingAddress {
  line1: string;
  line2?: string;
  city: string;
  state?: string;
  postalCode: string;
  country: string;
}

export interface BillingCustomerProfile {
  billingName: string;
  address: BillingAddress;
  taxIds: Array<{ type: TaxIdType; value: string }>;
}

export interface InvoiceRecord {
  id: string;
  workspaceId: string;
  tierId: string;
  status: 'paid' | 'open' | 'overdue' | 'void';
  totalUsd: number;
  lines: Array<{ itemId: string; name: string; quantity: number; unitPriceUsd: number }>;
  viewAddress: string;
  documentAddress: string;
  createdAt: string;
}

export interface SubscriptionRecord {
  id: string;
  workspaceId: string;
  division: Division;
  tierId: string;
  status: 'active' | 'past_due' | 'suspended' | 'canceled';
  cancelAtPeriodEnd: boolean;
  addOns: Record<string, number>;
  dunningNotices: Array<{ day: number; kind: 'reminder' | 'warning' | 'suspension'; sentAt: string }>;
  currentPeriodStart?: string;
  currentPeriodEnd?: string;
  updatedAt: string;
}

export function isSubscriptionValid(sub: SubscriptionRecord | null | undefined, nowMs = Date.now()): boolean {
  if (!sub || sub.status !== 'active') return false;
  if (!sub.currentPeriodEnd) return true;
  const endMs = Date.parse(sub.currentPeriodEnd);
  return Number.isFinite(endMs) && endMs > nowMs;
}

export interface CheckoutResult {
  subscription: SubscriptionRecord;
  invoice: InvoiceRecord;
  sessionId?: string;
  checkoutUrl?: string;
}

export interface PaymentsDriver {
  readonly driverName: 'local' | 'live';
  hydrate(): Promise<void>;
  loadWorkspaceBilling?(workspaceId: string): Promise<{ subscription: SubscriptionRecord | null; invoices: InvoiceRecord[] }>;
  checkout(params: {
    workspaceId: string;
    division: Division;
    tierId: string;
    addOns?: Record<string, number>;
    successUrl?: string;
    cancelUrl?: string;
  }): CheckoutResult | Promise<CheckoutResult>;
  getSubscription(workspaceId: string): SubscriptionRecord | null | Promise<SubscriptionRecord | null>;
  listInvoices(workspaceId: string): InvoiceRecord[] | Promise<InvoiceRecord[]>;
  cancelAtPeriodEnd(workspaceId: string): SubscriptionRecord | null | Promise<SubscriptionRecord | null>;
  resume(workspaceId: string): SubscriptionRecord | null | Promise<SubscriptionRecord | null>;
  runDunningStep(workspaceId: string, overdueDays: number): SubscriptionRecord | null;
  createInvoiceSubscription?(params: {
    workspaceId: string;
    division: Division;
    tierId: string;
    daysUntilDue?: number;
  }): Promise<{ subscriptionId: string; invoiceId: string; daysUntilDue: number }>;
  markInvoicePaidOutOfBand?(workspaceId: string, invoiceId: string): Promise<InvoiceRecord | null>;
  listActiveRecurringPrices?(): Promise<Array<{ id: string; product: string; unitAmountUsd: number; interval: string }>>;
  setBillingProfile?(workspaceId: string, profile: BillingCustomerProfile): Promise<BillingCustomerProfile>;
  getBillingProfile?(workspaceId: string): Promise<BillingCustomerProfile | null>;
}

/**
 * Local in-process payments ledger implementing the full billing path (API-064).
 */
export class LocalPaymentsDriver implements PaymentsDriver {
  readonly driverName = 'local' as const;
  private subscriptions = new Map<string, SubscriptionRecord>();
  private invoices = new Map<string, InvoiceRecord[]>();

  constructor(private readonly store?: ApisStore) {}

  async hydrate(): Promise<void> {
    // Normalized SQL tables (subscriptions, invoices) are queried directly via ApisStore.
  }

  private persistSubscription(sub: SubscriptionRecord): void {
    if (!this.store) return;
    void this.store.upsertSubscription({
      id: sub.id,
      workspaceId: sub.workspaceId,
      division: sub.division,
      tierId: sub.tierId,
      status: sub.status,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
      addOnsJson: JSON.stringify(sub.addOns),
      dunningNoticesJson: JSON.stringify(sub.dunningNotices),
      currentPeriodStart: sub.currentPeriodStart ?? null,
      currentPeriodEnd: sub.currentPeriodEnd ?? null,
    });
  }

  private persistInvoice(inv: InvoiceRecord): void {
    if (!this.store) return;
    void this.store.insertInvoice({
      id: inv.id,
      workspaceId: inv.workspaceId,
      tierId: inv.tierId,
      status: inv.status,
      totalUsd: inv.totalUsd,
      linesJson: JSON.stringify(inv.lines),
      viewAddress: inv.viewAddress,
      documentAddress: inv.documentAddress,
    });
  }

  async loadWorkspaceBilling(workspaceId: string): Promise<{
    subscription: SubscriptionRecord | null;
    invoices: InvoiceRecord[];
  }> {
    if (!this.store) {
      return {
        subscription: this.getSubscription(workspaceId),
        invoices: this.listInvoices(workspaceId),
      };
    }
    const subRow = await this.store.getSubscription(workspaceId);
    let subscription: SubscriptionRecord | null = null;
    if (subRow) {
      subscription = {
        id: subRow.id,
        workspaceId: subRow.workspaceId,
        division: subRow.division as Division,
        tierId: subRow.tierId,
        status: subRow.status as SubscriptionRecord['status'],
        cancelAtPeriodEnd: subRow.cancelAtPeriodEnd,
        addOns: JSON.parse(subRow.addOnsJson) as Record<string, number>,
        dunningNotices: JSON.parse(subRow.dunningNoticesJson) as SubscriptionRecord['dunningNotices'],
        ...(subRow.currentPeriodStart ? { currentPeriodStart: subRow.currentPeriodStart } : {}),
        ...(subRow.currentPeriodEnd ? { currentPeriodEnd: subRow.currentPeriodEnd } : {}),
        updatedAt: subRow.updatedAt,
      };
      this.subscriptions.set(workspaceId, subscription);
    }

    const invRows = await this.store.listInvoices(workspaceId);
    const invoices: InvoiceRecord[] = invRows.map((row) => ({
      id: row.id,
      workspaceId: row.workspaceId,
      tierId: row.tierId,
      status: row.status as InvoiceRecord['status'],
      totalUsd: row.totalUsd,
      lines: JSON.parse(row.linesJson) as InvoiceRecord['lines'],
      viewAddress: row.viewAddress,
      documentAddress: row.documentAddress,
      createdAt: row.createdAt,
    }));
    this.invoices.set(workspaceId, invoices);
    return { subscription, invoices };
  }

  checkout(params: {
    workspaceId: string;
    division: Division;
    tierId: string;
    addOns?: Record<string, number>;
  }): { subscription: SubscriptionRecord; invoice: InvoiceRecord } {
    const tier = CATALOGUE_TIERS.find((t) => t.id === params.tierId);
    if (!tier || tier.division !== params.division) {
      throw new Error(`Tier ${params.tierId} does not belong to division ${params.division}.`);
    }

    const lines: InvoiceRecord['lines'] = [
      { itemId: tier.id, name: tier.name, quantity: 1, unitPriceUsd: tier.priceUsd },
    ];
    const cleanAddOns: Record<string, number> = {};
    for (const [addOnId, qty] of Object.entries(params.addOns ?? {})) {
      const def = CATALOGUE_ADDONS.find((a) => a.id === addOnId);
      if (!def || !def.eligibleTiers.includes(tier.id) || qty <= 0) continue;
      const boundedQty = Math.min(qty, def.maxQuantity);
      cleanAddOns[addOnId] = boundedQty;
      lines.push({ itemId: def.id, name: def.name, quantity: boundedQty, unitPriceUsd: def.priceUsd });
      if (def.monthlyFeeUsd && def.monthlyFeeUsd > 0) {
        lines.push({
          itemId: `${def.id}_monthly`,
          name: `${def.name} (monthly recurring)`,
          quantity: boundedQty,
          unitPriceUsd: def.monthlyFeeUsd,
        });
      }
    }

    const totalUsd = lines.reduce((sum, l) => sum + l.quantity * l.unitPriceUsd, 0);
    const invId = `inv_${nanoid(10)}`;
    const invoice: InvoiceRecord = {
      id: invId,
      workspaceId: params.workspaceId,
      tierId: tier.id,
      status: 'paid',
      totalUsd,
      lines,
      viewAddress: `/dashboard/billing/invoices/${invId}`,
      documentAddress: `/api/billing/invoices/${invId}/document`,
      createdAt: new Date().toISOString(),
    };

    const existingList = this.invoices.get(params.workspaceId) ?? [];
    this.invoices.set(params.workspaceId, [invoice, ...existingList]);

    const now = new Date();
    const periodEnd = tier.interval === 'month' ? new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000) : undefined;
    const sub: SubscriptionRecord = {
      id: `sub_${nanoid(10)}`,
      workspaceId: params.workspaceId,
      division: params.division,
      tierId: tier.id,
      status: 'active',
      cancelAtPeriodEnd: false,
      addOns: cleanAddOns,
      dunningNotices: [],
      currentPeriodStart: now.toISOString(),
      ...(periodEnd ? { currentPeriodEnd: periodEnd.toISOString() } : {}),
      updatedAt: now.toISOString(),
    };
    this.subscriptions.set(params.workspaceId, sub);
    this.persistSubscription(sub);
    this.persistInvoice(invoice);
    return { subscription: sub, invoice };
  }

  getSubscription(workspaceId: string): SubscriptionRecord | null {
    return this.subscriptions.get(workspaceId) ?? null;
  }

  listInvoices(workspaceId: string): InvoiceRecord[] {
    return this.invoices.get(workspaceId) ?? [];
  }

  cancelAtPeriodEnd(workspaceId: string): SubscriptionRecord | null {
    const sub = this.subscriptions.get(workspaceId);
    if (!sub) return null;
    sub.cancelAtPeriodEnd = true;
    sub.updatedAt = new Date().toISOString();
    this.persistSubscription(sub);
    return sub;
  }

  resume(workspaceId: string): SubscriptionRecord | null {
    const sub = this.subscriptions.get(workspaceId);
    if (!sub) return null;
    sub.cancelAtPeriodEnd = false;
    sub.status = 'active';
    sub.updatedAt = new Date().toISOString();
    this.persistSubscription(sub);
    return sub;
  }

  /**
   * Dunning schedule (API-059): day 1 reminder, day 7 warning, day 14 suspension.
   */
  runDunningStep(workspaceId: string, overdueDays: number): SubscriptionRecord | null {
    const sub = this.subscriptions.get(workspaceId);
    if (!sub) return null;
    const now = new Date().toISOString();
    if (overdueDays >= 14) {
      sub.status = 'suspended';
      sub.dunningNotices.push({ day: 14, kind: 'suspension', sentAt: now });
    } else if (overdueDays >= 7) {
      sub.status = 'past_due';
      sub.dunningNotices.push({ day: 7, kind: 'warning', sentAt: now });
    } else if (overdueDays >= 1) {
      sub.status = 'past_due';
      sub.dunningNotices.push({ day: 1, kind: 'reminder', sentAt: now });
    }
    sub.updatedAt = now;
    this.persistSubscription(sub);
    return sub;
  }

  async createInvoiceSubscription(params: {
    workspaceId: string;
    division: Division;
    tierId: string;
    daysUntilDue?: number;
  }): Promise<{ subscriptionId: string; invoiceId: string; daysUntilDue: number }> {
    const tier = CATALOGUE_TIERS.find((t) => t.id === params.tierId);
    if (!tier) throw new Error(`Unknown tier "${params.tierId}".`);
    if (tier.division !== params.division) {
      throw new Error(`Tier "${tier.name}" belongs to ${tier.division}, not ${params.division}.`);
    }
    const daysUntilDue = params.daysUntilDue ?? 30;
    const subId = `sub_inv_${Math.random().toString(36).slice(2, 10)}`;
    const invId = `inv_${Math.random().toString(36).slice(2, 10)}`;
    const now = new Date().toISOString();
    const sub: SubscriptionRecord = {
      id: subId,
      workspaceId: params.workspaceId,
      division: params.division,
      tierId: tier.id,
      status: 'active',
      cancelAtPeriodEnd: false,
      addOns: {},
      dunningNotices: [],
      updatedAt: now,
    };
    this.subscriptions.set(params.workspaceId, sub);
    this.persistSubscription(sub);
    const inv: InvoiceRecord = {
      id: invId,
      workspaceId: params.workspaceId,
      tierId: tier.id,
      status: 'open',
      totalUsd: tier.priceUsd,
      lines: [{ itemId: tier.id, name: tier.name, quantity: 1, unitPriceUsd: tier.priceUsd }],
      viewAddress: `/dashboard/billing/invoices/${invId}`,
      documentAddress: `/api/billing/invoices/${invId}/pdf`,
      createdAt: now,
    };
    const existing = this.invoices.get(params.workspaceId) ?? [];
    existing.push(inv);
    this.invoices.set(params.workspaceId, existing);
    this.persistInvoice(inv);
    return { subscriptionId: subId, invoiceId: invId, daysUntilDue };
  }

  async markInvoicePaidOutOfBand(workspaceId: string, invoiceId: string): Promise<InvoiceRecord | null> {
    await this.loadWorkspaceBilling(workspaceId);
    const list = this.invoices.get(workspaceId) ?? [];
    const inv = list.find((i) => i.id === invoiceId);
    if (!inv) return null;
    inv.status = 'paid';
    this.persistInvoice(inv);
    return inv;
  }

  async listActiveRecurringPrices(): Promise<Array<{ id: string; product: string; unitAmountUsd: number; interval: string }>> {
    return CATALOGUE_TIERS.concat([] as unknown as TierDefinition[])
      .filter((t) => t.interval === 'month' && t.priceUsd > 0)
      .map((t) => ({ id: `price_${t.id}`, product: t.name, unitAmountUsd: t.priceUsd, interval: 'month' }));
  }

  async setBillingProfile(workspaceId: string, profile: BillingCustomerProfile): Promise<BillingCustomerProfile> {
    for (const tax of profile.taxIds) {
      if (!SUPPORTED_TAX_ID_TYPES.includes(tax.type)) {
        throw new Error(`Unsupported tax ID type "${tax.type}".`);
      }
    }
    if (this.store) {
      await this.store.setStateJson(`billing_profile:${workspaceId}`, profile);
    }
    return profile;
  }

  async getBillingProfile(workspaceId: string): Promise<BillingCustomerProfile | null> {
    if (!this.store) return null;
    return this.store.getStateJson<BillingCustomerProfile>(`billing_profile:${workspaceId}`);
  }
}
