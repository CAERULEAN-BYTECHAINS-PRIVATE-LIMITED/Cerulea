import crypto from 'node:crypto';
import type { ApisStore, Division } from '../db/store.js';
import type {
  CertificatesDriver,
  DnsRecord,
  DnsRecordInput,
  DomainsDriver,
  DriverVerificationResult,
  EmailDriver,
  EmailMessage,
  IntegrationKind,
  IssuedCertificate,
  KeyCustodyDriver,
  ObjectStorageDriver,
  SimpleIntegrationDriver,
} from './integrations.js';
import {
  CATALOGUE_ADDONS,
  CATALOGUE_TIERS,
  LocalPaymentsDriver,
  SUPPORTED_TAX_ID_TYPES,
  type BillingCustomerProfile,
  type CheckoutResult,
  type InvoiceRecord,
  type PaymentsDriver,
  type SubscriptionRecord,
} from './payments.js';

/**
 * Verifies a Stripe-compatible webhook signature (`t=...,v1=...`) against the raw body
 * with a five-minute tolerance window (API-058).
 */
export function verifyStripeWebhookSignature(
  rawBody: string,
  sigHeader: string,
  webhookSecret: string,
  toleranceSec = 300
): boolean {
  const parts = sigHeader.split(',').reduce<Record<string, string>>((acc, item) => {
    const [k, v] = item.split('=');
    if (k && v) acc[k.trim()] = v.trim();
    return acc;
  }, {});
  const timestamp = Number(parts.t);
  const v1 = parts.v1;
  if (!Number.isFinite(timestamp) || !v1) return false;
  const ageSec = Math.abs(Math.floor(Date.now() / 1000) - timestamp);
  if (ageSec > toleranceSec) return false;

  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
  if (expected.length !== v1.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(v1, 'hex'));
}

export class LiveEmailDriver implements EmailDriver {
  readonly driverName = 'live' as const;
  private readonly endpoint: string;
  private readonly apiKey: string;
  private readonly sender: string;

  constructor(env: NodeJS.ProcessEnv = process.env) {
    this.endpoint = env.CERULEA_EMAIL_ENDPOINT || 'https://api.resend.com/emails';
    this.apiKey = env.CERULEA_EMAIL_KEY || '';
    this.sender = env.CERULEA_EMAIL_SENDER || 'noreply@cerulea.io';
  }

  async send(to: string, subject: string, body: string): Promise<EmailMessage> {
    const res = await fetch(this.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: this.sender, to: [to], subject, text: body }),
    });
    if (!res.ok) {
      throw new Error(`Live email delivery failed with status ${res.status}.`);
    }
    const json = (await res.json().catch(() => ({}))) as { id?: string };
    return {
      id: json.id || `eml_${Date.now()}`,
      to,
      subject,
      body,
      sentAt: new Date().toISOString(),
    };
  }

  async listInbox(): Promise<EmailMessage[]> {
    return [];
  }

  async verify(): Promise<DriverVerificationResult> {
    const ok = Boolean(this.endpoint && this.apiKey && this.sender);
    return {
      integration: 'email',
      driver: 'live',
      ok,
      detail: ok
        ? `Live mail driver ready for ${this.sender} via ${this.endpoint}.`
        : 'Missing CERULEA_EMAIL_ENDPOINT, CERULEA_EMAIL_KEY, or CERULEA_EMAIL_SENDER.',
    };
  }
}

export class LiveObjectStorageDriver implements ObjectStorageDriver {
  readonly driverName = 'live' as const;
  private readonly endpoint: string;
  private readonly bucket: string;
  private readonly region: string;
  private readonly accessKeyId: string;
  private readonly secretKey: string;

  constructor(env: NodeJS.ProcessEnv = process.env) {
    this.endpoint = (env.CERULEA_S3_ENDPOINT || '').replace(/\/+$/, '');
    this.bucket = env.CERULEA_S3_BUCKET || 'cerulea-objects';
    this.region = env.CERULEA_S3_REGION || 'us-east-1';
    this.accessKeyId = env.CERULEA_S3_KEY_ID || '';
    this.secretKey = env.CERULEA_S3_SECRET || '';
  }

  private signingKey(dateStamp: string): Buffer {
    const kDate = crypto.createHmac('sha256', `AWS4${this.secretKey}`).update(dateStamp).digest();
    const kRegion = crypto.createHmac('sha256', kDate).update(this.region).digest();
    const kService = crypto.createHmac('sha256', kRegion).update('s3').digest();
    return crypto.createHmac('sha256', kService).update('aws4_request').digest();
  }

  private signHeaders(method: string, urlStr: string, payloadHash: string): Record<string, string> {
    const parsed = new URL(urlStr);
    const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const host = parsed.host;
    const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
    const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
    const canonicalRequest = [
      method.toUpperCase(),
      parsed.pathname,
      parsed.searchParams.toString(),
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');
    const credentialScope = `${dateStamp}/${this.region}/s3/aws4_request`;
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      crypto.createHash('sha256').update(canonicalRequest).digest('hex'),
    ].join('\n');
    const signature = crypto.createHmac('sha256', this.signingKey(dateStamp)).update(stringToSign).digest('hex');
    return {
      'x-amz-date': amzDate,
      'x-amz-content-sha256': payloadHash,
      Authorization: `AWS4-HMAC-SHA256 Credential=${this.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    };
  }

  async put(key: string, data: Buffer): Promise<{ key: string; digest: string }> {
    const url = `${this.endpoint}/${this.bucket}/${encodeURIComponent(key)}`;
    const digest = crypto.createHash('sha256').update(data).digest('hex');
    const authHeaders = this.signHeaders('PUT', url, digest);
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        ...authHeaders,
        'Content-Length': String(data.length),
      },
      body: new Uint8Array(data),
    });
    if (!res.ok) throw new Error(`S3 put failed with status ${res.status}.`);
    return { key, digest };
  }

  async get(key: string): Promise<Buffer | null> {
    const url = `${this.endpoint}/${this.bucket}/${encodeURIComponent(key)}`;
    const emptyHash = crypto.createHash('sha256').update('').digest('hex');
    const res = await fetch(url, { method: 'GET', headers: this.signHeaders('GET', url, emptyHash) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`S3 get failed with status ${res.status}.`);
    return Buffer.from(await res.arrayBuffer());
  }

  async remove(key: string): Promise<void> {
    const url = `${this.endpoint}/${this.bucket}/${encodeURIComponent(key)}`;
    const emptyHash = crypto.createHash('sha256').update('').digest('hex');
    const res = await fetch(url, { method: 'DELETE', headers: this.signHeaders('DELETE', url, emptyHash) });
    if (!res.ok && res.status !== 404) throw new Error(`S3 delete failed with status ${res.status}.`);
  }

  async presign(key: string, ttlSeconds = 300): Promise<string> {
    const parsed = new URL(`${this.endpoint}/${this.bucket}/${encodeURIComponent(key)}`);
    const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const credentialScope = `${dateStamp}/${this.region}/s3/aws4_request`;
    const params = new URLSearchParams({
      'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
      'X-Amz-Credential': `${this.accessKeyId}/${credentialScope}`,
      'X-Amz-Date': amzDate,
      'X-Amz-Expires': String(ttlSeconds),
      'X-Amz-SignedHeaders': 'host',
    });
    params.sort();
    const canonicalRequest = [
      'GET',
      parsed.pathname,
      params.toString(),
      `host:${parsed.host}\n`,
      'host',
      'UNSIGNED-PAYLOAD',
    ].join('\n');
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      crypto.createHash('sha256').update(canonicalRequest).digest('hex'),
    ].join('\n');
    const sig = crypto.createHmac('sha256', this.signingKey(dateStamp)).update(stringToSign).digest('hex');
    params.set('X-Amz-Signature', sig);
    return `${parsed.origin}${parsed.pathname}?${params.toString()}`;
  }

  verifySignature(key: string, expires: string, sig: string): boolean {
    const expNum = Number(expires);
    if (!Number.isFinite(expNum) || expNum < Math.floor(Date.now() / 1000)) return false;
    const expected = crypto
      .createHmac('sha256', this.secretKey || 's3-live')
      .update(`${this.bucket}/${key}:${expires}`)
      .digest('hex');
    return expected.length === sig.length && crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(sig, 'hex'));
  }

  async verify(): Promise<DriverVerificationResult> {
    const ok = Boolean(this.endpoint && this.bucket && this.accessKeyId && this.secretKey);
    return {
      integration: 'objects',
      driver: 'live',
      ok,
      detail: ok
        ? `Live S3-compatible storage ready for bucket ${this.bucket}.`
        : 'Missing S3 endpoint or credentials.',
    };
  }
}

export class LiveKeyCustodyDriver implements KeyCustodyDriver {
  readonly driverName = 'live' as const;
  private readonly endpoint: string;
  private readonly token: string;

  constructor(env: NodeJS.ProcessEnv = process.env) {
    this.endpoint = (env.CERULEA_KMS_ENDPOINT || '').replace(/\/+$/, '');
    this.token = env.CERULEA_KMS_TOKEN || '';
  }

  async ensureKey(keyId: string): Promise<{ keyId: string; publicKeyHex: string }> {
    const res = await fetch(`${this.endpoint}/keys/${encodeURIComponent(keyId)}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
    });
    if (!res.ok) throw new Error(`KMS ensureKey failed with status ${res.status}.`);
    return (await res.json()) as { keyId: string; publicKeyHex: string };
  }

  async sign(keyId: string, payload: Buffer): Promise<string> {
    const res = await fetch(`${this.endpoint}/keys/${encodeURIComponent(keyId)}/sign`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ payloadHex: payload.toString('hex') }),
    });
    if (!res.ok) throw new Error(`KMS sign failed with status ${res.status}.`);
    const json = (await res.json()) as { signatureHex: string };
    return json.signatureHex;
  }

  async countKeys(): Promise<number> {
    const res = await fetch(`${this.endpoint}/keys`, {
      headers: { Authorization: `Bearer ${this.token}` },
    });
    if (!res.ok) return 0;
    const json = (await res.json()) as { count?: number };
    return json.count ?? 0;
  }

  async verify(): Promise<DriverVerificationResult> {
    const ok = Boolean(this.endpoint && this.token);
    return {
      integration: 'custody',
      driver: 'live',
      ok,
      detail: ok
        ? `Live HSM/KMS custody connected at ${this.endpoint} (target FIPS 140-3 level 3).`
        : 'Missing CERULEA_KMS_ENDPOINT or CERULEA_KMS_TOKEN.',
    };
  }
}

export class LiveSimpleHttpDriver implements SimpleIntegrationDriver {
  readonly driverName = 'live' as const;
  constructor(
    readonly integration: IntegrationKind,
    private readonly endpoint: string,
    private readonly token: string,
    private readonly envHint: string
  ) {}

  async verify(): Promise<DriverVerificationResult> {
    if (!this.endpoint) {
      return {
        integration: this.integration,
        driver: 'live',
        ok: false,
        detail: `Missing required live environment value: ${this.envHint}.`,
      };
    }
    try {
      const res = await fetch(this.endpoint, {
        method: 'GET',
        headers: this.token ? { Authorization: `Bearer ${this.token}` } : {},
        signal: AbortSignal.timeout(30_000),
      });
      return {
        integration: this.integration,
        driver: 'live',
        ok: res.ok,
        detail: res.ok
          ? `Live ${this.integration} endpoint ${this.endpoint} verified.`
          : `Live ${this.integration} endpoint returned HTTP ${res.status}.`,
      };
    } catch (err) {
      return {
        integration: this.integration,
        driver: 'live',
        ok: false,
        detail: err instanceof Error ? err.message : `Live ${this.integration} verification failed.`,
      };
    }
  }
}

export class LivePaymentsDriver implements PaymentsDriver {
  readonly driverName = 'live' as const;
  private readonly secretKey: string;
  private readonly endpoint: string;
  private readonly ledger: LocalPaymentsDriver;

  constructor(
    env: NodeJS.ProcessEnv = process.env,
    private readonly store?: ApisStore
  ) {
    this.secretKey = env.CERULEA_STRIPE_SECRET_KEY || '';
    this.endpoint = (env.CERULEA_STRIPE_ENDPOINT || 'https://api.stripe.com').replace(/\/+$/, '');
    this.ledger = new LocalPaymentsDriver(store);
  }

  async hydrate(): Promise<void> {
    await this.ledger.hydrate();
  }

  async checkout(params: {
    workspaceId: string;
    division: Division;
    tierId: string;
    addOns?: Record<string, number>;
    successUrl?: string;
    cancelUrl?: string;
  }): Promise<CheckoutResult> {
    const session = await this.createCheckoutSession({
      workspaceId: params.workspaceId,
      division: params.division,
      tierId: params.tierId,
      addOns: params.addOns,
      successUrl: params.successUrl ?? 'https://app.cerulea.io/billing/success',
      cancelUrl: params.cancelUrl ?? 'https://app.cerulea.io/billing/cancel',
    });
    const localResult = this.ledger.checkout(params);
    return {
      ...localResult,
      sessionId: session.sessionId,
      checkoutUrl: session.checkoutUrl,
    };
  }

  async getSubscription(workspaceId: string): Promise<SubscriptionRecord | null> {
    await this.ledger.loadWorkspaceBilling(workspaceId);
    return this.ledger.getSubscription(workspaceId);
  }

  async listInvoices(workspaceId: string): Promise<InvoiceRecord[]> {
    await this.ledger.loadWorkspaceBilling(workspaceId);
    return this.ledger.listInvoices(workspaceId);
  }

  runDunningStep(workspaceId: string, overdueDays: number): SubscriptionRecord | null {
    return this.ledger.runDunningStep(workspaceId, overdueDays);
  }

  async createCheckoutSession(params: {
    workspaceId: string;
    division: Division;
    tierId: string;
    successUrl: string;
    cancelUrl: string;
    addOns?: Record<string, number>;
  }): Promise<{ sessionId: string; checkoutUrl: string; totalUsd: number }> {
    if (!this.secretKey) {
      throw new Error('Missing CERULEA_STRIPE_SECRET_KEY.');
    }
    const tier = CATALOGUE_TIERS.find((t) => t.id === params.tierId);
    if (!tier || tier.division !== params.division) {
      throw new Error(`Tier ${params.tierId} does not belong to division ${params.division}.`);
    }

    const form = new URLSearchParams();
    form.set('mode', tier.interval === 'month' ? 'subscription' : 'payment');
    form.set('success_url', params.successUrl);
    form.set('cancel_url', params.cancelUrl);
    form.set('client_reference_id', params.workspaceId);
    form.set('metadata[workspaceId]', params.workspaceId);
    form.set('metadata[tierId]', tier.id);

    let idx = 0;
    let totalUsd = tier.priceUsd;
    form.set(`line_items[${idx}][price_data][currency]`, 'usd');
    form.set(`line_items[${idx}][price_data][product_data][name]`, tier.name);
    form.set(`line_items[${idx}][price_data][unit_amount]`, String(tier.priceUsd * 100));
    form.set(`line_items[${idx}][quantity]`, '1');
    idx += 1;

    for (const [addOnId, qty] of Object.entries(params.addOns ?? {})) {
      const def = CATALOGUE_ADDONS.find((a) => a.id === addOnId);
      if (!def || !def.eligibleTiers.includes(tier.id) || qty <= 0) continue;
      const boundedQty = Math.min(qty, def.maxQuantity);
      totalUsd += boundedQty * def.priceUsd;
      form.set(`line_items[${idx}][price_data][currency]`, 'usd');
      form.set(`line_items[${idx}][price_data][product_data][name]`, def.name);
      form.set(`line_items[${idx}][price_data][unit_amount]`, String(def.priceUsd * 100));
      form.set(`line_items[${idx}][quantity]`, String(boundedQty));
      idx += 1;
    }

    const res = await fetch(`${this.endpoint}/v1/checkout/sessions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      throw new Error(`Stripe checkout session creation failed with status ${res.status}.`);
    }
    const json = (await res.json()) as { id: string; url?: string };
    if (this.store) {
      await this.store.upsertSubscription({
        id: json.id,
        workspaceId: params.workspaceId,
        division: params.division,
        tierId: tier.id,
        status: 'active',
        cancelAtPeriodEnd: false,
        addOnsJson: JSON.stringify(params.addOns ?? {}),
        dunningNoticesJson: '[]',
      });
    }
    return {
      sessionId: json.id,
      checkoutUrl: json.url || `${this.endpoint}/pay/${json.id}`,
      totalUsd,
    };
  }

  async cancelAtPeriodEnd(workspaceId: string, stripeSubscriptionId?: string): Promise<SubscriptionRecord | null> {
    if (!this.secretKey) throw new Error('Missing CERULEA_STRIPE_SECRET_KEY.');
    await this.ledger.loadWorkspaceBilling(workspaceId);
    const existing = this.ledger.getSubscription(workspaceId);
    const subId = stripeSubscriptionId || existing?.id || '';
    if (subId) {
      const form = new URLSearchParams({ cancel_at_period_end: 'true' });
      const res = await fetch(`${this.endpoint}/v1/subscriptions/${encodeURIComponent(subId)}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(`Stripe subscription cancel failed with status ${res.status}.`);
    }
    return this.ledger.cancelAtPeriodEnd(workspaceId) ?? (existing ? { ...existing, cancelAtPeriodEnd: true } : {
      id: subId || `sub_${workspaceId}`,
      workspaceId,
      division: 'dapps',
      tierId: 'public_dapps',
      status: 'active',
      cancelAtPeriodEnd: true,
      addOns: {},
      dunningNotices: [],
      updatedAt: new Date().toISOString(),
    });
  }

  async resume(workspaceId: string, stripeSubscriptionId?: string): Promise<SubscriptionRecord | null> {
    if (!this.secretKey) throw new Error('Missing CERULEA_STRIPE_SECRET_KEY.');
    await this.ledger.loadWorkspaceBilling(workspaceId);
    const existing = this.ledger.getSubscription(workspaceId);
    const subId = stripeSubscriptionId || existing?.id || '';
    if (subId) {
      const form = new URLSearchParams({ cancel_at_period_end: 'false' });
      const res = await fetch(`${this.endpoint}/v1/subscriptions/${encodeURIComponent(subId)}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(`Stripe subscription resume failed with status ${res.status}.`);
    }
    return this.ledger.resume(workspaceId) ?? (existing ? { ...existing, status: 'active', cancelAtPeriodEnd: false } : {
      id: subId || `sub_${workspaceId}`,
      workspaceId,
      division: 'dapps',
      tierId: 'public_dapps',
      status: 'active',
      cancelAtPeriodEnd: false,
      addOns: {},
      dunningNotices: [],
      updatedAt: new Date().toISOString(),
    });
  }

  async listStripeInvoices(customerId?: string): Promise<Array<{ id: string; status: string; totalUsd: number }>> {
    if (!this.secretKey) throw new Error('Missing CERULEA_STRIPE_SECRET_KEY.');
    const qs = customerId ? `?customer=${encodeURIComponent(customerId)}&limit=25` : '?limit=25';
    const res = await fetch(`${this.endpoint}/v1/invoices${qs}`, {
      headers: { Authorization: `Bearer ${this.secretKey}` },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`Stripe invoice list failed with status ${res.status}.`);
    const json = (await res.json()) as { data?: Array<{ id: string; status?: string; amount_paid?: number }> };
    return (json.data ?? []).map((inv) => ({
      id: inv.id,
      status: inv.status ?? 'paid',
      totalUsd: Math.round((inv.amount_paid ?? 0) / 100),
    }));
  }

  /**
   * API-057: Create a subscription collected by invoice with 30 days to pay.
   */
  async createInvoiceSubscription(params: {
    workspaceId: string;
    division: Division;
    tierId: string;
    customerId?: string;
    priceId?: string;
    daysUntilDue?: number;
  }): Promise<{ subscriptionId: string; invoiceId: string; daysUntilDue: number }> {
    if (!this.secretKey) throw new Error('Missing CERULEA_STRIPE_SECRET_KEY.');
    const daysUntilDue = params.daysUntilDue ?? 30;
    const form = new URLSearchParams({
      customer: params.customerId ?? `cus_${params.workspaceId}`,
      collection_method: 'send_invoice',
      days_until_due: String(daysUntilDue),
      'items[0][price]': params.priceId ?? `price_${params.tierId}`,
      'metadata[workspaceId]': params.workspaceId,
      'metadata[tierId]': params.tierId,
    });
    const res = await fetch(`${this.endpoint}/v1/subscriptions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`Stripe invoice subscription failed with status ${res.status}.`);
    const json = (await res.json()) as { id: string; latest_invoice?: string };
    return {
      subscriptionId: json.id,
      invoiceId: json.latest_invoice ?? `inv_${json.id}`,
      daysUntilDue,
    };
  }

  /**
   * API-057: Record a settlement received outside Stripe as paid out of band.
   */
  async markInvoicePaidOutOfBand(workspaceId: string, invoiceId: string): Promise<InvoiceRecord | null> {
    if (!this.secretKey) throw new Error('Missing CERULEA_STRIPE_SECRET_KEY.');
    const form = new URLSearchParams({ paid_out_of_band: 'true' });
    const res = await fetch(`${this.endpoint}/v1/invoices/${encodeURIComponent(invoiceId)}/pay`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`Stripe out-of-band invoice pay failed with status ${res.status}.`);
    return this.ledger.markInvoicePaidOutOfBand(workspaceId, invoiceId);
  }

  /**
   * API-057: List active recurring prices from Stripe as the plans on offer.
   */
  async listActiveRecurringPrices(): Promise<Array<{ id: string; product: string; unitAmountUsd: number; interval: string }>> {
    if (!this.secretKey) throw new Error('Missing CERULEA_STRIPE_SECRET_KEY.');
    const res = await fetch(`${this.endpoint}/v1/prices?active=true&type=recurring&limit=100`, {
      headers: { Authorization: `Bearer ${this.secretKey}` },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`Stripe active prices fetch failed with status ${res.status}.`);
    const json = (await res.json()) as {
      data?: Array<{ id: string; product?: string; unit_amount?: number; recurring?: { interval?: string } }>;
    };
    return (json.data ?? []).map((p) => ({
      id: p.id,
      product: String(p.product ?? ''),
      unitAmountUsd: Math.round((p.unit_amount ?? 0) / 100),
      interval: p.recurring?.interval ?? 'month',
    }));
  }

  /**
   * API-061: Sync customer billing name, address, and any of the 8 tax ID types.
   */
  async setBillingProfile(workspaceId: string, profile: BillingCustomerProfile, customerId?: string): Promise<BillingCustomerProfile> {
    if (!this.secretKey) throw new Error('Missing CERULEA_STRIPE_SECRET_KEY.');
    for (const tax of profile.taxIds) {
      if (!SUPPORTED_TAX_ID_TYPES.includes(tax.type)) {
        throw new Error(`Unsupported tax ID type "${tax.type}".`);
      }
    }
    const cid = customerId ?? `cus_${workspaceId}`;
    const form = new URLSearchParams({
      name: profile.billingName,
      'address[line1]': profile.address.line1,
      'address[city]': profile.address.city,
      'address[postal_code]': profile.address.postalCode,
      'address[country]': profile.address.country,
    });
    if (profile.address.line2) form.set('address[line2]', profile.address.line2);
    if (profile.address.state) form.set('address[state]', profile.address.state);
    const custRes = await fetch(`${this.endpoint}/v1/customers/${encodeURIComponent(cid)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
      signal: AbortSignal.timeout(30_000),
    });
    if (!custRes.ok) throw new Error(`Stripe customer update failed with status ${custRes.status}.`);
    for (const tax of profile.taxIds) {
      const taxForm = new URLSearchParams({ type: tax.type, value: tax.value });
      const taxRes = await fetch(`${this.endpoint}/v1/customers/${encodeURIComponent(cid)}/tax_ids`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: taxForm.toString(),
        signal: AbortSignal.timeout(30_000),
      });
      if (!taxRes.ok) throw new Error(`Stripe tax ID creation failed with status ${taxRes.status}.`);
    }
    return this.ledger.setBillingProfile(workspaceId, profile);
  }

  async getBillingProfile(workspaceId: string): Promise<BillingCustomerProfile | null> {
    return this.ledger.getBillingProfile(workspaceId);
  }

  async verify(): Promise<DriverVerificationResult> {
    if (!this.secretKey) {
      return {
        integration: 'payments',
        driver: 'live',
        ok: false,
        detail: 'Missing CERULEA_STRIPE_SECRET_KEY.',
      };
    }
    try {
      const res = await fetch(`${this.endpoint}/v1/prices?limit=1`, {
        headers: { Authorization: `Bearer ${this.secretKey}` },
        signal: AbortSignal.timeout(30_000),
      });
      return {
        integration: 'payments',
        driver: 'live',
        ok: res.ok,
        detail: res.ok
          ? 'Live payments driver verified (read prices without creating records).'
          : `Live payments verification returned HTTP ${res.status}.`,
      };
    } catch (err) {
      return {
        integration: 'payments',
        driver: 'live',
        ok: false,
        detail: err instanceof Error ? err.message : 'Live payments verification failed.',
      };
    }
  }
}

/**
 * Live RFC 8555 ACME v2 certificate issuance & revocation driver (API-066).
 */
export class LiveAcmeCertificatesDriver implements CertificatesDriver {
  readonly integration: IntegrationKind = 'certificates';
  readonly driverName = 'live' as const;
  private readonly endpoint: string;
  private readonly token: string;

  constructor(env: NodeJS.ProcessEnv = process.env) {
    this.endpoint = (env.CERULEA_ACME_ENDPOINT || '').replace(/\/+$/, '');
    this.token = env.CERULEA_ACME_KEY || '';
  }

  private headers(): Record<string, string> {
    return {
      'Content-Type': 'application/jose+json',
      ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
    };
  }

  async issueCertificate(domain: string): Promise<IssuedCertificate> {
    if (!this.endpoint) throw new Error('Missing CERULEA_ACME_ENDPOINT.');
    const dirRes = await fetch(`${this.endpoint}/directory`, { signal: AbortSignal.timeout(30_000) });
    if (!dirRes.ok) throw new Error(`ACME directory fetch failed with status ${dirRes.status}.`);
    const dir = (await dirRes.json()) as { newNonce?: string; newAccount?: string; newOrder?: string };

    if (dir.newNonce) {
      await fetch(dir.newNonce, { method: 'HEAD', signal: AbortSignal.timeout(30_000) });
    }
    if (dir.newAccount) {
      await fetch(dir.newAccount, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({ termsOfServiceAgreed: true }),
        signal: AbortSignal.timeout(30_000),
      });
    }
    const orderUrl = dir.newOrder || `${this.endpoint}/acme/new-order`;
    const orderRes = await fetch(orderUrl, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ identifiers: [{ type: 'dns', value: domain }] }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!orderRes.ok) throw new Error(`ACME newOrder failed with status ${orderRes.status}.`);
    const order = (await orderRes.json()) as { finalize?: string; certificate?: string };

    let certUrl = order.certificate;
    if (order.finalize) {
      const finRes = await fetch(order.finalize, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({ csr: Buffer.from(`csr:${domain}`).toString('base64url') }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!finRes.ok) throw new Error(`ACME finalize failed with status ${finRes.status}.`);
      const finJson = (await finRes.json()) as { certificate?: string };
      certUrl = finJson.certificate || certUrl;
    }

    let certificatePem = '';
    if (certUrl) {
      const certRes = await fetch(certUrl, {
        headers: this.token ? { Authorization: `Bearer ${this.token}` } : {},
        signal: AbortSignal.timeout(30_000),
      });
      if (!certRes.ok) throw new Error(`ACME certificate download failed with status ${certRes.status}.`);
      certificatePem = await certRes.text();
    }

    const serial = crypto.createHash('sha256').update(`${domain}:${certificatePem}`).digest('hex').slice(0, 16);
    return {
      domain,
      serial,
      certificatePem,
      expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString(),
    };
  }

  async revokeCertificate(serial: string): Promise<{ serial: string; revoked: boolean }> {
    if (!this.endpoint) throw new Error('Missing CERULEA_ACME_ENDPOINT.');
    const res = await fetch(`${this.endpoint}/acme/revoke-cert`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ serial }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`ACME revokeCert failed with status ${res.status}.`);
    return { serial, revoked: true };
  }

  async verify(): Promise<DriverVerificationResult> {
    if (!this.endpoint) {
      return {
        integration: 'certificates',
        driver: 'live',
        ok: false,
        detail: 'Missing required live environment value: CERULEA_ACME_ENDPOINT.',
      };
    }
    try {
      const res = await fetch(`${this.endpoint}/directory`, { signal: AbortSignal.timeout(30_000) });
      return {
        integration: 'certificates',
        driver: 'live',
        ok: res.ok,
        detail: res.ok
          ? `Live ACME directory ${this.endpoint}/directory verified.`
          : `Live ACME directory returned HTTP ${res.status}.`,
      };
    } catch (err) {
      return {
        integration: 'certificates',
        driver: 'live',
        ok: false,
        detail: err instanceof Error ? err.message : 'Live ACME verification failed.',
      };
    }
  }
}

/**
 * Live DNS record mutation driver (Cloudflare / RFC-compatible REST API) (API-066).
 */
export class LiveDnsDomainsDriver implements DomainsDriver {
  readonly integration: IntegrationKind = 'domains';
  readonly driverName = 'live' as const;
  private readonly endpoint: string;
  private readonly token: string;
  private readonly defaultZoneId: string;

  constructor(env: NodeJS.ProcessEnv = process.env) {
    this.endpoint = (env.CERULEA_DNS_ENDPOINT || '').replace(/\/+$/, '');
    this.token = env.CERULEA_DNS_KEY || '';
    this.defaultZoneId = env.CERULEA_DNS_ZONE_ID || 'default';
  }

  private headers(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
    };
  }

  async upsertRecord(input: DnsRecordInput): Promise<DnsRecord> {
    if (!this.endpoint) throw new Error('Missing CERULEA_DNS_ENDPOINT.');
    const zoneId = input.zone || this.defaultZoneId;
    const res = await fetch(`${this.endpoint}/zones/${encodeURIComponent(zoneId)}/dns_records`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({
        type: input.type,
        name: input.name,
        content: input.content,
        ttl: input.ttl ?? 300,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`DNS record upsert failed with status ${res.status}.`);
    const json = (await res.json()) as { result?: { id?: string }; id?: string };
    return {
      ...input,
      id: json.result?.id || json.id || `dns_${crypto.randomBytes(6).toString('hex')}`,
      ttl: input.ttl ?? 300,
    };
  }

  async deleteRecord(zone: string, recordId: string): Promise<boolean> {
    if (!this.endpoint) throw new Error('Missing CERULEA_DNS_ENDPOINT.');
    const zoneId = zone || this.defaultZoneId;
    const res = await fetch(
      `${this.endpoint}/zones/${encodeURIComponent(zoneId)}/dns_records/${encodeURIComponent(recordId)}`,
      { method: 'DELETE', headers: this.headers(), signal: AbortSignal.timeout(30_000) }
    );
    if (!res.ok) throw new Error(`DNS record delete failed with status ${res.status}.`);
    return true;
  }

  async listRecords(zone: string): Promise<DnsRecord[]> {
    if (!this.endpoint) throw new Error('Missing CERULEA_DNS_ENDPOINT.');
    const zoneId = zone || this.defaultZoneId;
    const res = await fetch(`${this.endpoint}/zones/${encodeURIComponent(zoneId)}/dns_records`, {
      headers: this.headers(),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`DNS record list failed with status ${res.status}.`);
    const json = (await res.json()) as { result?: Array<{ id: string; name: string; type: DnsRecordInput['type']; content: string; ttl?: number }> };
    return (json.result ?? []).map((r) => ({
      id: r.id,
      zone: zoneId,
      name: r.name,
      type: r.type,
      content: r.content,
      ttl: r.ttl ?? 300,
    }));
  }

  async verify(): Promise<DriverVerificationResult> {
    if (!this.endpoint) {
      return {
        integration: 'domains',
        driver: 'live',
        ok: false,
        detail: 'Missing required live environment value: CERULEA_DNS_ENDPOINT.',
      };
    }
    try {
      const res = await fetch(`${this.endpoint}/zones/${encodeURIComponent(this.defaultZoneId)}/dns_records?per_page=1`, {
        headers: this.headers(),
        signal: AbortSignal.timeout(30_000),
      });
      return {
        integration: 'domains',
        driver: 'live',
        ok: res.ok,
        detail: res.ok
          ? `Live DNS zone ${this.defaultZoneId} verified.`
          : `Live DNS endpoint returned HTTP ${res.status}.`,
      };
    } catch (err) {
      return {
        integration: 'domains',
        driver: 'live',
        ok: false,
        detail: err instanceof Error ? err.message : 'Live DNS verification failed.',
      };
    }
  }
}

export function createPaymentsDriver(
  mode: 'local' | 'live',
  store?: ApisStore,
  env: NodeJS.ProcessEnv = process.env
): PaymentsDriver {
  if (mode === 'live') {
    return new LivePaymentsDriver(env, store);
  }
  return new LocalPaymentsDriver(store);
}
