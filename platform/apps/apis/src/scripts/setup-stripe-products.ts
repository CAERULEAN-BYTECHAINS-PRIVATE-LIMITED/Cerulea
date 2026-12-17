import { pathToFileURL } from 'node:url';
import { CATALOGUE_ADDONS, CATALOGUE_TIERS } from '../drivers/payments.js';

export interface StripeCatalogueEntry {
  id: string;
  name: string;
  division: string;
  unitAmountCents: number;
  currency: 'usd';
  interval: 'month' | 'once' | 'per_use';
  metadata: Record<string, string>;
}

/**
 * Builds the exact 43 catalogue entries (7 tiers + 35 add-ons + 1 pay-per-use)
 * from the canonical Cerulea APIs catalogue (API-055, API-065).
 */
export function buildStripeCatalogueEntries(): StripeCatalogueEntry[] {
  const tiers: StripeCatalogueEntry[] = CATALOGUE_TIERS.map((t) => ({
    id: t.id,
    name: `Cerulea ${t.name}`,
    division: t.division,
    unitAmountCents: t.priceUsd * 100,
    currency: 'usd',
    interval: t.interval,
    metadata: { ceruleaId: t.id, kind: 'tier', division: t.division },
  }));

  const addOns: StripeCatalogueEntry[] = CATALOGUE_ADDONS.map((a) => ({
    id: a.id,
    name: `Cerulea ${a.name}`,
    division: a.division,
    unitAmountCents: a.priceUsd * 100,
    currency: 'usd',
    interval: a.interval,
    metadata: { ceruleaId: a.id, kind: a.interval === 'per_use' ? 'pay_per_use' : 'add_on', division: a.division, grantKey: a.grantKey },
  }));

  return [...tiers, ...addOns];
}

export async function setupStripeProducts(opts: {
  secretKey: string;
  endpoint?: string;
  fetchFn?: typeof fetch;
  log?: (line: string) => void;
}): Promise<Record<string, string>> {
  const secretKey = opts.secretKey.trim();
  if (!secretKey) {
    throw new Error('CERULEA_STRIPE_SECRET_KEY is required to create catalogue entries in Stripe.');
  }
  const endpoint = (opts.endpoint ?? 'https://api.stripe.com').replace(/\/+$/, '');
  const fetchFn = opts.fetchFn ?? fetch;
  const log = opts.log ?? console.log;
  const entries = buildStripeCatalogueEntries();
  const priceMap: Record<string, string> = {};

  for (const entry of entries) {
    const prodForm = new URLSearchParams({
      name: entry.name,
      'metadata[ceruleaId]': entry.id,
      'metadata[division]': entry.division,
    });
    const prodRes = await fetchFn(`${endpoint}/v1/products`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: prodForm.toString(),
      signal: AbortSignal.timeout(30_000),
    });
    if (!prodRes.ok) {
      throw new Error(`Failed to create Stripe product for ${entry.id}: HTTP ${prodRes.status}`);
    }
    const prodJson = (await prodRes.json()) as { id: string };

    const priceForm = new URLSearchParams({
      product: prodJson.id,
      currency: entry.currency,
      unit_amount: String(entry.unitAmountCents),
      'metadata[ceruleaId]': entry.id,
    });
    if (entry.interval === 'month') {
      priceForm.set('recurring[interval]', 'month');
    } else if (entry.interval === 'per_use') {
      priceForm.set('recurring[interval]', 'month');
      priceForm.set('recurring[usage_type]', 'metered');
    }
    const priceRes = await fetchFn(`${endpoint}/v1/prices`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: priceForm.toString(),
      signal: AbortSignal.timeout(30_000),
    });
    if (!priceRes.ok) {
      throw new Error(`Failed to create Stripe price for ${entry.id}: HTTP ${priceRes.status}`);
    }
    const priceJson = (await priceRes.json()) as { id: string };
    priceMap[entry.id] = priceJson.id;
    log(`CERULEA_STRIPE_PRICE_${entry.id.toUpperCase()}=${priceJson.id}`);
  }

  return priceMap;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const secretKey = process.env.CERULEA_STRIPE_SECRET_KEY ?? '';
  setupStripeProducts({
    secretKey,
    endpoint: process.env.CERULEA_STRIPE_ENDPOINT,
  }).catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
