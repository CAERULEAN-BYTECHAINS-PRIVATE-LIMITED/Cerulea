import crypto from 'node:crypto';
import { INTEGRATION_CATALOG, validateIntegrationCredentials } from './catalog';
import { fetchWithRetry, loadDecryptedCredentials, logDriverEvent } from './credentials';
import { runLiveProbe } from './liveProbes';
import { signWebhookPayload } from './webhooks';
import type { DriverMode, DriverResult } from './types';

export async function runIntegrationTest(input: {
  projectId: string;
  integrationId: string;
  mode?: DriverMode;
  credentials?: Record<string, string>;
}): Promise<DriverResult> {
  const start = Date.now();
  const meta = INTEGRATION_CATALOG[input.integrationId];
  if (!meta) {
    return {
      ok: false,
      mode: input.mode ?? 'local',
      integrationId: input.integrationId,
      category: 'unknown',
      message: `Unknown integration '${input.integrationId}'.`,
      latencyMs: Date.now() - start,
    };
  }

  const loaded = await loadDecryptedCredentials(input.projectId, input.integrationId, input.credentials);
  const mode: DriverMode = input.mode ?? (loaded.environment === 'prod' ? 'live' : 'local');
  const formatErr = validateIntegrationCredentials(input.integrationId, loaded.credentials);
  if (formatErr) {
    return {
      ok: false, mode, integrationId: input.integrationId, category: meta.category,
      message: formatErr, latencyMs: Date.now() - start,
    };
  }

  if (mode === 'local') {
    const deliveryId = `loc-${crypto.randomUUID().slice(0, 8)}`;
    logDriverEvent(input.projectId, input.integrationId, 'driver.test.local', { ok: true, deliveryId });
    return {
      ok: true, mode: 'local', integrationId: input.integrationId, category: meta.category,
      deliveryId, message: `Local driver passed contract check for '${input.integrationId}' (${meta.category}).`,
      latencyMs: Date.now() - start,
    };
  }

  try {
    return await runLiveProbe({
      projectId: input.projectId,
      integrationId: input.integrationId,
      meta,
      creds: loaded.credentials,
      start,
    });
  } catch (err: any) {
    return {
      ok: false, mode: 'live', integrationId: input.integrationId, category: meta.category,
      message: err?.message ?? 'Live provider test failed.', latencyMs: Date.now() - start,
    };
  }
}

export async function dispatchIntegrationEvent(input: {
  projectId: string;
  integrationId: string;
  event: string;
  payload: Record<string, unknown>;
  mode?: DriverMode;
}): Promise<DriverResult> {
  const start = Date.now();
  const meta = INTEGRATION_CATALOG[input.integrationId];
  if (!meta) {
    return {
      ok: false, mode: input.mode ?? 'local', integrationId: input.integrationId,
      category: 'unknown', message: `Unknown integration '${input.integrationId}'.`,
      latencyMs: Date.now() - start,
    };
  }

  const loaded = await loadDecryptedCredentials(input.projectId, input.integrationId);
  const mode: DriverMode = input.mode ?? (loaded.environment === 'prod' ? 'live' : 'local');
  const deliveryId = `dlv-${crypto.randomUUID().slice(0, 8)}`;
  const rawBody = JSON.stringify({
    id: deliveryId,
    projectId: input.projectId,
    event: input.event,
    timestamp: new Date().toISOString(),
    data: input.payload,
  });
  const sigSecret = loaded.credentials.secret || loaded.credentials.webhookSecret || 'local-dev-secret';
  const signature = signWebhookPayload(rawBody, sigSecret);

  if (mode === 'local') {
    logDriverEvent(input.projectId, input.integrationId, 'driver.dispatch.local', {
      deliveryId, event: input.event, signature,
    });
    return {
      ok: true, mode: 'local', integrationId: input.integrationId, category: meta.category,
      deliveryId, signature, message: `Dispatched '${input.event}' via local driver (${deliveryId}).`,
      latencyMs: Date.now() - start,
    };
  }

  const targetUrl = loaded.credentials.webhookUrl || loaded.credentials.url;
  if (!targetUrl) {
    return {
      ok: false, mode: 'live', integrationId: input.integrationId, category: meta.category,
      deliveryId, message: `Missing outbound endpoint URL for live dispatch on '${input.integrationId}'.`,
      latencyMs: Date.now() - start,
    };
  }

  try {
    const { res, attempts } = await fetchWithRetry(
      targetUrl,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Cerulea-API/1.0',
          'X-Cerulea-Delivery': deliveryId,
          'X-Cerulea-Signature': signature,
        },
        body: rawBody,
      },
      2,
    );
    logDriverEvent(input.projectId, input.integrationId, 'driver.dispatch.live', {
      deliveryId, event: input.event, status: res.status, attempts, ok: res.ok || res.status === 204,
    });
    return {
      ok: res.ok || res.status === 204, mode: 'live', integrationId: input.integrationId,
      category: meta.category, deliveryId, signature, status: res.status, attempts,
      message: res.ok || res.status === 204 ? `Delivered '${input.event}' (HTTP ${res.status}).` : `Delivery failed (HTTP ${res.status}).`,
      latencyMs: Date.now() - start,
    };
  } catch (err: any) {
    logDriverEvent(input.projectId, input.integrationId, 'driver.dispatch.error', {
      deliveryId, event: input.event, error: err?.message ?? String(err),
    });
    return {
      ok: false, mode: 'live', integrationId: input.integrationId, category: meta.category,
      deliveryId, message: err?.message ?? 'Webhook delivery failed.', latencyMs: Date.now() - start,
    };
  }
}
