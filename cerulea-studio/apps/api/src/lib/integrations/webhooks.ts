import crypto from 'node:crypto';
import { WEBHOOK_TOLERANCE_SEC } from './types';

/**
 * HMAC-SHA256 outbound webhook signing (`EXT-015`) and inbound verification
 * with a 5-minute timestamp tolerance and replay guard (`API-058`).
 */

const processedInboundEvents = new Set<string>();

export function signWebhookPayload(rawBody: string, secret: string, timestampSec?: number): string {
  const ts = timestampSec ?? Math.floor(Date.now() / 1000);
  const mac = crypto
    .createHmac('sha256', secret)
    .update(`${ts}.${rawBody}`, 'utf8')
    .digest('hex');
  return `t=${ts},v1=${mac}`;
}

export function verifyInboundWebhook(input: {
  rawBody: string;
  signatureHeader: string;
  secret: string;
  eventId?: string;
  nowSec?: number;
}): { ok: boolean; duplicate?: boolean; error?: string } {
  const { rawBody, signatureHeader, secret, eventId } = input;
  const nowSec = input.nowSec ?? Math.floor(Date.now() / 1000);
  if (!secret) return { ok: false, error: 'Signing secret is not configured for this integration.' };
  if (!signatureHeader) return { ok: false, error: 'Missing webhook signature header.' };

  const parts: Record<string, string> = {};
  for (const chunk of signatureHeader.split(',')) {
    const idx = chunk.indexOf('=');
    if (idx > 0) parts[chunk.slice(0, idx).trim()] = chunk.slice(idx + 1).trim();
  }
  const ts = Number(parts.t);
  const sig = parts.v1 ?? '';
  if (!Number.isFinite(ts) || !sig) {
    return { ok: false, error: 'Malformed signature header (expected t=<unix>,v1=<hex>).' };
  }
  if (Math.abs(nowSec - ts) > WEBHOOK_TOLERANCE_SEC) {
    return { ok: false, error: 'Webhook timestamp outside 5-minute tolerance window.' };
  }

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${ts}.${rawBody}`, 'utf8')
    .digest('hex');
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(sig, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, error: 'Invalid webhook signature.' };
  }

  if (eventId) {
    if (processedInboundEvents.has(eventId)) return { ok: true, duplicate: true };
    processedInboundEvents.add(eventId);
  }
  return { ok: true, duplicate: false };
}
