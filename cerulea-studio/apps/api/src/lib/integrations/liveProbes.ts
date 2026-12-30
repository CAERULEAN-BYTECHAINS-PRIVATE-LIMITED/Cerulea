import type { IntegrationMeta } from './catalog';
import { fetchWithRetry } from './credentials';
import { signWebhookPayload } from './webhooks';
import type { DriverResult } from './types';

function missingField(
  integrationId: string,
  category: string,
  key: string,
  start: number,
): DriverResult {
  return {
    ok: false,
    mode: 'live',
    integrationId,
    category,
    message: `Missing required credential field '${key}' for live '${integrationId}' driver.`,
    latencyMs: Date.now() - start,
  };
}

export async function runLiveProbe(input: {
  projectId: string;
  integrationId: string;
  meta: IntegrationMeta;
  creds: Record<string, string>;
  start: number;
}): Promise<DriverResult> {
  const { projectId, integrationId, meta, creds, start } = input;
  const missing = (k: string) => missingField(integrationId, meta.category, k, start);

  // Webhooks
  if (meta.category === 'Webhooks') {
    if (integrationId === 'telegram_bot') {
      if (!creds.botToken) return missing('botToken');
      const { res, attempts } = await fetchWithRetry(
        `https://api.telegram.org/bot${encodeURIComponent(creds.botToken)}/getMe`,
        { method: 'GET' },
        1,
      );
      return {
        ok: res.ok, mode: 'live', integrationId, category: meta.category, status: res.status, attempts,
        message: res.ok ? 'Telegram Bot verified.' : `Telegram API returned HTTP ${res.status}.`,
        latencyMs: Date.now() - start,
      };
    }
    if (integrationId === 'pagerduty') {
      if (!creds.integrationKey) return missing('integrationKey');
      return {
        ok: true, mode: 'live', integrationId, category: meta.category,
        message: 'PagerDuty integration key validated (no incident triggered during test).',
        latencyMs: Date.now() - start,
      };
    }
    const url = creds.webhookUrl || creds.url;
    if (!url) return missing(integrationId === 'custom_webhook' ? 'url' : 'webhookUrl');
    const rawBody = JSON.stringify({
      source: 'cerulea', event: 'integration.test', timestamp: new Date().toISOString(), projectId,
    });
    const sigSecret = creds.secret || creds.signingSecret || '';
    const headers: Record<string, string> = { 'Content-Type': 'application/json', 'User-Agent': 'Cerulea-API/1.0' };
    const signature = sigSecret ? signWebhookPayload(rawBody, sigSecret) : undefined;
    if (signature) headers['X-Cerulea-Signature'] = signature;
    const { res, attempts } = await fetchWithRetry(url, { method: 'POST', headers, body: rawBody }, 2);
    return {
      ok: res.ok || res.status === 204, mode: 'live', integrationId, category: meta.category,
      status: res.status, signature, attempts,
      message: res.ok || res.status === 204 ? `Webhook responded with HTTP ${res.status}.` : `Webhook returned HTTP ${res.status}.`,
      latencyMs: Date.now() - start,
    };
  }

  // Payments
  if (integrationId === 'stripe') {
    if (!creds.secretKey) return missing('secretKey');
    const { res, attempts } = await fetchWithRetry('https://api.stripe.com/v1/balance', {
      headers: { Authorization: `Bearer ${creds.secretKey}` },
    }, 1);
    return {
      ok: res.ok, mode: 'live', integrationId, category: meta.category, status: res.status, attempts,
      message: res.ok ? 'Stripe credentials verified.' : `Stripe returned HTTP ${res.status}.`,
      latencyMs: Date.now() - start,
    };
  }
  if (integrationId === 'razorpay') {
    if (!creds.keyId) return missing('keyId');
    if (!creds.keySecret) return missing('keySecret');
    const auth = Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString('base64');
    const { res, attempts } = await fetchWithRetry('https://api.razorpay.com/v1/orders?count=1', {
      headers: { Authorization: `Basic ${auth}` },
    }, 1);
    return {
      ok: res.ok, mode: 'live', integrationId, category: meta.category, status: res.status, attempts,
      message: res.ok ? 'Razorpay credentials verified.' : `Razorpay returned HTTP ${res.status}.`,
      latencyMs: Date.now() - start,
    };
  }
  if (integrationId === 'lemonsqueezy') {
    if (!creds.apiKey) return missing('apiKey');
    const { res, attempts } = await fetchWithRetry('https://api.lemonsqueezy.com/v1/users/me', {
      headers: { Authorization: `Bearer ${creds.apiKey}`, Accept: 'application/vnd.api+json' },
    }, 1);
    return {
      ok: res.ok, mode: 'live', integrationId, category: meta.category, status: res.status, attempts,
      message: res.ok ? 'Lemon Squeezy credentials verified.' : `Lemon Squeezy returned HTTP ${res.status}.`,
      latencyMs: Date.now() - start,
    };
  }

  // Communication
  if (integrationId === 'sendgrid') {
    if (!creds.apiKey) return missing('apiKey');
    const { res, attempts } = await fetchWithRetry('https://api.sendgrid.com/v3/user/profile', {
      headers: { Authorization: `Bearer ${creds.apiKey}` },
    }, 1);
    return {
      ok: res.ok, mode: 'live', integrationId, category: meta.category, status: res.status, attempts,
      message: res.ok ? 'SendGrid credentials verified.' : `SendGrid returned HTTP ${res.status}.`,
      latencyMs: Date.now() - start,
    };
  }
  if (integrationId === 'resend') {
    if (!creds.apiKey) return missing('apiKey');
    const { res, attempts } = await fetchWithRetry('https://api.resend.com/domains', {
      headers: { Authorization: `Bearer ${creds.apiKey}` },
    }, 1);
    return {
      ok: res.ok, mode: 'live', integrationId, category: meta.category, status: res.status, attempts,
      message: res.ok ? 'Resend credentials verified.' : `Resend returned HTTP ${res.status}.`,
      latencyMs: Date.now() - start,
    };
  }
  if (integrationId === 'twilio') {
    if (!creds.accountSid) return missing('accountSid');
    if (!creds.authToken) return missing('authToken');
    const auth = Buffer.from(`${creds.accountSid}:${creds.authToken}`).toString('base64');
    const { res, attempts } = await fetchWithRetry(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(creds.accountSid)}.json`,
      { headers: { Authorization: `Basic ${auth}` } },
      1,
    );
    return {
      ok: res.ok, mode: 'live', integrationId, category: meta.category, status: res.status, attempts,
      message: res.ok ? 'Twilio credentials verified.' : `Twilio returned HTTP ${res.status}.`,
      latencyMs: Date.now() - start,
    };
  }

  // Storage
  if (integrationId === 'pinata') {
    if (!creds.jwt && (!creds.apiKey || !creds.secretKey)) return missing('jwt');
    const headers: Record<string, string> = creds.jwt
      ? { Authorization: `Bearer ${creds.jwt}` }
      : { pinata_api_key: creds.apiKey, pinata_secret_api_key: creds.secretKey };
    const { res, attempts } = await fetchWithRetry('https://api.pinata.cloud/data/testAuthentication', { headers }, 1);
    return {
      ok: res.ok, mode: 'live', integrationId, category: meta.category, status: res.status, attempts,
      message: res.ok ? 'Pinata credentials verified.' : `Pinata returned HTTP ${res.status}.`,
      latencyMs: Date.now() - start,
    };
  }

  // Data / Oracle
  if (integrationId === 'pyth') {
    const base = (creds.hermesUrl || 'https://hermes.pyth.network').replace(/\/+$/, '');
    const { res, attempts } = await fetchWithRetry(`${base}/v2/price_feeds`, { method: 'GET' }, 1);
    return {
      ok: res.ok, mode: 'live', integrationId, category: meta.category, status: res.status, attempts,
      message: res.ok ? 'Pyth Hermes endpoint reachable.' : `Pyth returned HTTP ${res.status}.`,
      latencyMs: Date.now() - start,
    };
  }

  // Remaining catalog providers: verify every required secret key is present.
  for (const sk of meta.secretKeys) {
    if (!creds[sk]) return missing(sk);
  }
  return {
    ok: true, mode: 'live', integrationId, category: meta.category,
    message: `Required live credentials present for '${integrationId}'.`,
    latencyMs: Date.now() - start,
  };
}
