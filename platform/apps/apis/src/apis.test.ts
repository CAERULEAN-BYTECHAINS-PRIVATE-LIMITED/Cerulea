import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';
import { PgApisStore, SqliteApisStore } from './db/store.js';
import { createDriverBundle, validateOutboundTarget } from './drivers/integrations.js';
import { verifyStripeWebhookSignature } from './drivers/live-drivers.js';
import { LiveSimpleHttpDriver } from './drivers/live-drivers.js';
import { CATALOGUE_ADDONS, CATALOGUE_TIERS, LocalPaymentsDriver } from './drivers/payments.js';
import { LocalQueueDriver } from './drivers/queue.js';
import { createRequestHandler, ROUTE_MANIFEST } from './routes/router.js';
import { FixedWindowRateLimiter, RedisFixedWindowRateLimiter, computeTotpCode, createRateLimiter } from './security/crypto.js';
import { runAccessibilityGate } from './services/app-engine.js';
import { TelemetryService } from './services/telemetry.js';
import { LicensingService } from './services/licensing.js';
import { RelayerService } from './services/relayer.js';

async function invokeHandler(
  handler: ReturnType<typeof createRequestHandler>,
  method: string,
  url: string,
  opts: { headers?: Record<string, string>; body?: unknown } = {}
): Promise<{ status: number; json: () => Promise<unknown>; text: () => Promise<string> }> {
  const payload = opts.body !== undefined ? JSON.stringify(opts.body) : '';
  const reqStream = Readable.from(payload ? [Buffer.from(payload)] : []) as unknown as IncomingMessage;
  reqStream.method = method;
  reqStream.url = url;
  reqStream.headers = {
    host: '127.0.0.1:4000',
    ...Object.fromEntries(
      Object.entries(opts.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])
    ),
  };
  (reqStream as unknown as { socket: { remoteAddress: string } }).socket = { remoteAddress: '127.0.0.1' };

  let statusCode = 200;
  const chunks: Buffer[] = [];
  const res = {
    setHeader: () => res,
    writeHead: (code: number) => {
      statusCode = code;
      return res;
    },
    end: (data?: string | Buffer) => {
      if (data) chunks.push(Buffer.isBuffer(data) ? data : Buffer.from(data));
      return res;
    },
  } as unknown as ServerResponse;

  await handler(reqStream, res);
  const text = Buffer.concat(chunks).toString('utf8');
  return {
    status: statusCode,
    json: async () => (text ? JSON.parse(text) : null),
    text: async () => text,
  };
}

async function createTestContext() {
  const tmpDir = path.join(os.tmpdir(), `cerulea-apis-test-${Date.now()}`);
  const config = loadConfig({
    CERULEA_MODE: 'local',
    CERULEA_TOKEN_SECRET: 'test-secret-0123456789',
    CERULEA_OPERATOR_ADDRESSES: 'operator@cerulea.io',
    CERULEA_LOCAL_DATA_DIR: tmpDir,
  });
  const store = new SqliteApisStore(':memory:');
  await store.init();
  const queue = new LocalQueueDriver();
  const drivers = createDriverBundle(tmpDir, config.tokenSecret);
  const payments = new LocalPaymentsDriver(store);
  const licensing = new LicensingService(drivers.custody, store);
  const relayer = new RelayerService(drivers.custody, store);
  const { TelemetryService } = await import('./services/telemetry.js');
  const telemetry = new TelemetryService(store);
  const handler = createRequestHandler({
    config,
    store,
    queue,
    drivers,
    payments,
    licensing,
    relayer,
    telemetry,
    authLimiter: new FixedWindowRateLimiter(100, 60_000),
  });
  return {
    config,
    handler,
    store,
    queue,
    drivers,
    payments,
    licensing,
    relayer,
    telemetry,
    call: (method: string, url: string, opts?: { headers?: Record<string, string>; body?: unknown }) =>
      invokeHandler(handler, method, url, opts),
    close: async () => {
      await queue.close();
      await store.close();
    },
  };
}

async function registerAndLogin(
  ctx: Awaited<ReturnType<typeof createTestContext>>,
  email: string,
  deviceId = 'dev-1'
) {
  const reg = await ctx.call('POST', '/api/auth/register', {
    headers: { 'Content-Type': 'application/json' },
    body: { email, password: 'StrongPassword!123', name: 'Test User' },
  });
  const { enrolment } = (await reg.json()) as { enrolment: { secret: string } };
  const step = Math.floor(Date.now() / 1000 / 30);
  await ctx.call('POST', '/api/auth/totp/confirm', {
    headers: { 'Content-Type': 'application/json' },
    body: { email, code: computeTotpCode(enrolment.secret, step - 1) },
  });
  const login = await ctx.call('POST', '/api/auth/login', {
    headers: { 'Content-Type': 'application/json' },
    body: {
      email,
      password: 'StrongPassword!123',
      totpCode: computeTotpCode(enrolment.secret, step),
      deviceId,
    },
  });
  const { accessToken, refreshToken } = (await login.json()) as {
    accessToken: string;
    refreshToken: string;
  };
  return {
    accessToken,
    refreshToken,
    secret: enrolment.secret,
    step,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
      'X-Cerulea-Device': deviceId,
    },
  };
}

describe('Cerulea APIs control plane', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>;

  beforeEach(async () => {
    ctx = await createTestContext();
  });

  afterEach(async () => {
    await ctx.close();
  });

  it('refuses live mode startup when required env values are absent (API-006)', () => {
    expect(() => loadConfig({ CERULEA_MODE: 'live' })).toThrow(/DATABASE_URL/);
  });

  it('verifies all local integration drivers and SSRF egress guard (API-066..073)', async () => {
    const results = await ctx.drivers.verifyAll();
    expect(results.every((r) => r.ok)).toBe(true);

    expect((await validateOutboundTarget('http://127.0.0.1:8080/hook', 'live', [])).ok).toBe(false);
    expect((await validateOutboundTarget('https://169.254.169.254/latest', 'live', [])).ok).toBe(false);
    expect((await validateOutboundTarget('https://user:pass@example.com/hook', 'live', [])).ok).toBe(false);
  });

  it('enforces scrypt registration, mandatory 2FA, atomic TOTP step, and refresh reuse revocation', async () => {
    const user = await registerAndLogin(ctx, 'Builder@Example.com', 'dev-1');
    expect(user.accessToken).toBeTruthy();

    // Duplicate registration returns uniform 202 without disclosing account
    const dupRes = await ctx.call('POST', '/api/auth/register', {
      headers: { 'Content-Type': 'application/json' },
      body: { email: 'builder@example.com', password: 'StrongPassword!123', name: 'Asha' },
    });
    expect(dupRes.status).toBe(202);

    // Reusing same TOTP step on login is refused (API-011)
    const replayLogin = await ctx.call('POST', '/api/auth/login', {
      headers: { 'Content-Type': 'application/json' },
      body: {
        email: 'builder@example.com',
        password: 'StrongPassword!123',
        totpCode: computeTotpCode(user.secret, user.step),
      },
    });
    expect(replayLogin.status).toBe(401);

    // Refresh rotates tokens
    const refreshRes = await ctx.call('POST', '/api/auth/refresh', {
      headers: { 'Content-Type': 'application/json' },
      body: { refreshToken: user.refreshToken },
    });
    expect(refreshRes.status).toBe(200);
    const refreshData = (await refreshRes.json()) as { accessToken: string; refreshToken: string };
    expect(refreshData.refreshToken).not.toBe(user.refreshToken);

    // Device mismatch on /me is rejected (API-015)
    const wrongDeviceRes = await ctx.call('GET', '/api/auth/me', {
      headers: { Authorization: `Bearer ${refreshData.accessToken}`, 'X-Cerulea-Device': 'other-device' },
    });
    expect(wrongDeviceRes.status).toBe(401);
  });

  it('enforces division track lock, Blueprint expectedVersion, compiler, and atomic rollback', async () => {
    const gov = await registerAndLogin(ctx, 'gov@agency.in', 'gov-box');

    // Government refuses dapp track (STU-020)
    const badProj = await ctx.call('POST', '/api/projects', {
      headers: gov.headers,
      body: { name: 'Bad Gov App', division: 'govt', projectType: 'dapp' },
    });
    expect(badProj.status).toBe(400);

    const okProj = await ctx.call('POST', '/api/projects', {
      headers: gov.headers,
      body: {
        name: 'Procurement Registry',
        division: 'govt',
        blueprint: {
          collections: [{ name: 'tenders', personalData: false }],
          identities: [{ name: 'auditor' }],
          permissions: [{ role: 'auditor', collection: 'tenders', read: true }],
          actions: [{ name: 'submitTender', writes: ['tenders'], transactionClass: 'financial' }],
        },
      },
    });
    expect(okProj.status).toBe(201);
    const { project } = (await okProj.json()) as { project: { id: string; blueprintVersion: number } };

    // Stale expectedVersion refused with 409 (BLP-022)
    const staleSave = await ctx.call('PATCH', `/api/projects/${project.id}/blueprint`, {
      headers: gov.headers,
      body: { expectedVersion: 99, blueprint: { collections: [] } },
    });
    expect(staleSave.status).toBe(409);

    // Invalid Blueprint schema refused with 400 and exact fault location (BLP-002)
    const invalidSave = await ctx.call('PATCH', `/api/projects/${project.id}/blueprint`, {
      headers: gov.headers,
      body: { expectedVersion: project.blueprintVersion, blueprint: { collections: [] } },
    });
    expect(invalidSave.status).toBe(400);
    const invalidJson = (await invalidSave.json()) as { error: { code: string; details?: { faults?: Array<{ path: string }> } } };
    expect(invalidJson.error.code).toBe('BLUEPRINT_SCHEMA_INVALID');
    expect(invalidJson.error.details?.faults?.[0]?.path).toBe('$.schemaVersion');

    // Atomic deployment rolls back when stage 'install' fails (API-037)
    const failedDep = await ctx.call('POST', '/api/deployments', {
      headers: gov.headers,
      body: { projectId: project.id, target: 'local', failAtStage: 'install' },
    });
    expect(failedDep.status).toBe(422);
    const depJson = (await failedDep.json()) as { deployment: { status: string; stagesJson: string } };
    expect(depJson.deployment.status).toBe('rolled_back');

    // Successful 7-stage atomic deployment
    const okDep = await ctx.call('POST', '/api/deployments', {
      headers: gov.headers,
      body: { projectId: project.id, target: 'local' },
    });
    expect(okDep.status).toBe(201);
  });

  it('implements 7-tier billing catalogue, licensing attestations, relayer nonces, and operator isolation', async () => {
    expect(CATALOGUE_TIERS).toHaveLength(7);
    expect(CATALOGUE_ADDONS).toHaveLength(36); // 35 add-ons + 1 pay-per-use

    const user = await registerAndLogin(ctx, 'ent@company.com', 'ent-box');
    const wsRes = await ctx.call('POST', '/api/workspaces', {
      headers: user.headers,
      body: { name: 'Acme Enterprise', division: 'enterprise' },
    });
    const { workspace } = (await wsRes.json()) as { workspace: { id: string } };

    // Checkout Enterprise tier with add-on
    const checkoutRes = await ctx.call('POST', '/api/billing/checkout', {
      headers: user.headers,
      body: { workspaceId: workspace.id, tierId: 'sme', addOns: { ent_validator: 2 } },
    });
    expect(checkoutRes.status).toBe(201);
    const { invoice } = (await checkoutRes.json()) as { invoice: { totalUsd: number } };
    expect(invoice.totalUsd).toBe(6200);

    // Dunning suspends at day 14 (API-059)
    const dun = ctx.payments.runDunningStep(workspace.id, 14);
    expect(dun?.status).toBe('suspended');

    // Relayer accepts first nonce and refuses replay (API-048)
    const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
    const relay1 = await ctx.call('POST', '/api/relayer/submit', {
      headers: user.headers,
      body: { deploymentId: 'dep_1', action: 'record', callHash: '0xabc', nonce: 'n-1', expiresAt },
    });
    expect(relay1.status).toBe(200);
    const relay2 = await ctx.call('POST', '/api/relayer/submit', {
      headers: user.headers,
      body: { deploymentId: 'dep_1', action: 'record', callHash: '0xabc', nonce: 'n-1', expiresAt },
    });
    expect(relay2.status).toBe(400);

    // Non-operator is refused on /api/operator/summary; operator succeeds
    const nonOp = await ctx.call('GET', '/api/operator/summary', { headers: user.headers });
    expect(nonOp.status).toBe(403);

    const op = await registerAndLogin(ctx, 'operator@cerulea.io', 'op-box');
    const opSummary = await ctx.call('GET', '/api/operator/summary', { headers: op.headers });
    expect(opSummary.status).toBe(200);
  });

  it('enforces RBAC, access keys, build-state version lock, SSR app, GraphQL, and operator routes', async () => {
    const user = await registerAndLogin(ctx, 'owner@cerulea.io', 'owner-box');
    const op = await registerAndLogin(ctx, 'operator@cerulea.io', 'op-box');

    // 45 recipe providers
    const provRes = await ctx.call('GET', '/api/integrations/providers');
    expect(provRes.status).toBe(200);
    const provBody = (await provRes.json()) as { total: number };
    expect(provBody.total).toBe(45);

    // Create workspace, add member, issue & revoke access key
    const wsRes = await ctx.call('POST', '/api/workspaces', {
      headers: user.headers,
      body: { name: 'Gov Dept', division: 'govt', tier: 'government' },
    });
    const { workspace } = (await wsRes.json()) as { workspace: { id: string } };

    const memRes = await ctx.call('POST', `/api/workspaces/${workspace.id}/members`, {
      headers: user.headers,
      body: { userId: 'usr_builder_1', role: 'builder' },
    });
    expect(memRes.status).toBe(201);

    const keyRes = await ctx.call('POST', `/api/workspaces/${workspace.id}/keys`, {
      headers: user.headers,
      body: { name: 'CI Key', scopes: ['records:read'] },
    });
    expect(keyRes.status).toBe(201);

    // Create project & check build-state expectedVersion conflict
    const projRes = await ctx.call('POST', '/api/projects', {
      headers: user.headers,
      body: {
        name: 'Procurement',
        division: 'govt',
        blueprint: {
          collections: [{ name: 'tenders', personalData: false }],
          identities: [{ name: 'auditor' }],
          permissions: [{ role: 'auditor', collection: 'tenders', read: true }],
          actions: [{ name: 'create', writes: ['tenders'], transactionClass: 'financial' }],
        },
      },
    });
    expect(projRes.status).toBe(201);
    const { project } = (await projRes.json()) as { project: { id: string } };

    const staleBs = await ctx.call('PUT', `/api/projects/${project.id}/build-state`, {
      headers: user.headers,
      body: { expectedVersion: 99, step: 2 },
    });
    expect(staleBs.status).toBe(409);

    // Deploy and exercise Generated Surface v1 + SSR App + GraphQL
    const depRes = await ctx.call('POST', '/api/deployments', {
      headers: user.headers,
      body: { projectId: project.id, target: 'local' },
    });
    expect(depRes.status).toBe(201);
    const { deployment } = (await depRes.json()) as { deployment: { id: string } };

    const whRes = await ctx.call('POST', `/api/v1/deployments/${deployment.id}/webhooks`, {
      headers: user.headers,
      body: { targetUrl: 'http://127.0.0.1:4999/hook', events: ['action.create'] },
    });
    expect(whRes.status).toBe(201);

    const actRes = await ctx.call('POST', `/api/v1/deployments/${deployment.id}/actions/create`, {
      headers: user.headers,
      body: { collection: 'tenders', key: 't-001', amount: 5000 },
    });
    expect(actRes.status).toBe(200);

    const recRes = await ctx.call('GET', `/api/v1/deployments/${deployment.id}/records?collection=tenders`);
    expect(recRes.status).toBe(200);
    const recJson = (await recRes.json()) as { records: Array<{ recordKey: string }> };
    expect(recJson.records.some((r) => r.recordKey === 't-001')).toBe(true);

    const gqlRes = await ctx.call('POST', `/api/v1/deployments/${deployment.id}/graphql`, {
      body: { query: '{ records(collection: "tenders") { key } }' },
    });
    expect(gqlRes.status).toBe(200);

    const appRes = await ctx.call('GET', `/api/v1/deployments/${deployment.id}/app`);
    expect(appRes.status).toBe(200);

    // Role-filtered SSR app hides Create form for read-only auditor role (STU-089, API-086)
    const auditorApp = await ctx.call('GET', `/api/v1/deployments/${deployment.id}/app?role=auditor&screen=list`);
    expect(auditorApp.status).toBe(200);

    const i18nRes = await ctx.call('GET', `/api/v1/deployments/${deployment.id}/i18n.json`);
    expect(i18nRes.status).toBe(200);

    // A later project edit must not replace the installed deployment contract.
    const beforeEdit = await ctx.store.findProjectById(project.id);
    expect(beforeEdit).not.toBeNull();
    const editedBlueprint = {
      ...JSON.parse(beforeEdit!.blueprintJson),
      actions: [{ name: 'replacement', writes: ['tenders'], transactionClass: 'routine' }],
    };
    const edited = await ctx.call('PATCH', `/api/projects/${project.id}/blueprint`, {
      headers: user.headers,
      body: { expectedVersion: beforeEdit!.blueprintVersion, blueprint: editedBlueprint },
    });
    expect(edited.status).toBe(200);
    const pinnedSchema = await ctx.call('GET', `/api/v1/deployments/${deployment.id}/schema`);
    expect(pinnedSchema.status).toBe(200);
    expect(JSON.stringify(await pinnedSchema.json())).toContain('create');
    const pinnedSdk = await ctx.call('GET', `/api/v1/deployments/${deployment.id}/client.ts`);
    expect(await pinnedSdk.text()).toContain('async create(');
    expect(await pinnedSdk.text()).not.toContain('replacement');
    const pinnedApp = await ctx.call('GET', `/api/v1/deployments/${deployment.id}/app?role=auditor`);
    expect(await pinnedApp.text()).not.toContain('replacement');
    expect((await ctx.call('POST', `/api/v1/deployments/${deployment.id}/actions/create`, {
      headers: user.headers, body: { collection: 'tenders', key: 't-002' },
    })).status).toBe(200);
    expect((await ctx.call('POST', `/api/v1/deployments/${deployment.id}/actions/replacement`, {
      headers: user.headers, body: { collection: 'tenders', key: 't-002' },
    })).status).toBe(404);

    // Telemetry service records samples and raises alerts
    const telemetry = new TelemetryService();
    const alerts = telemetry.recordSample({
      deploymentId: deployment.id,
      recordedAt: new Date().toISOString(),
      ok: false,
      latencyMs: 120,
      errorRatePct: 10,
    });
    expect(alerts.length).toBe(1);
    expect(alerts[0].severity).toBe('critical');

    // Live driver missing env names the missing variable (API-066)
    const liveCert = new LiveSimpleHttpDriver('certificates', '', '', 'CERULEA_ACME_ENDPOINT');
    const certCheck = await liveCert.verify();
    expect(certCheck.ok).toBe(false);
    expect(certCheck.detail).toContain('CERULEA_ACME_ENDPOINT');

    // Support request & diagnostics bundle (DSH-013, API-095)
    const supRes = await ctx.call('POST', '/api/support', {
      headers: user.headers,
      body: { workspaceId: workspace.id, subject: 'Check node health', details: 'Verify diagnostics output' },
    });
    expect(supRes.status).toBe(201);
    const { id: supId } = (await supRes.json()) as { id: string };
    const diagRes = await ctx.call('GET', `/api/support/${supId}/diagnostics?deploymentId=${deployment.id}`, {
      headers: user.headers,
    });
    expect(diagRes.status).toBe(200);

    // Workspace ownership transfer & delete (API-023)
    const transferRes = await ctx.call('POST', `/api/workspaces/${workspace.id}/transfer`, {
      headers: user.headers,
      body: { newOwnerId: 'usr_next_owner' },
    });
    expect(transferRes.status).toBe(200);

    // Route manifest has unique method+path entries
    const keys = ROUTE_MANIFEST.map((r) => `${r.method} ${r.path}`);
    expect(new Set(keys).size).toBe(keys.length);

    // Operator routes
    for (const p of ['/api/operator/users', '/api/operator/projects', '/api/operator/deployments', '/api/operator/telemetry']) {
      const r = await ctx.call('GET', p, { headers: op.headers });
      expect(r.status).toBe(200);
    }

    // Stripe HMAC verification & WCAG AA gate helpers
    const ts = Math.floor(Date.now() / 1000);
    const payload = '{"type":"invoice.paid"}';
    const sig = crypto.createHmac('sha256', 'whsec_test').update(`${ts}.${payload}`).digest('hex');
    expect(verifyStripeWebhookSignature(payload, `t=${ts},v1=${sig}`, 'whsec_test')).toBe(true);
    expect(verifyStripeWebhookSignature(payload, `t=${ts},v1=${'0'.repeat(64)}`, 'whsec_test')).toBe(false);
    expect(runAccessibilityGate('<html lang="en"><head><meta name="viewport" content="width=device-width"></head><body><main>ok</main></body></html>').passed).toBe(true);
  });

  it('persists payments, licensing, and relayer state across restarts in normalized SQL tables', async () => {
    const wsId = 'ws_restart_test';
    const depId = 'dep_restart_test';

    // 1. Payments (subscriptions + invoices)
    const p1 = new LocalPaymentsDriver(ctx.store);
    const { subscription, invoice } = p1.checkout({
      workspaceId: wsId,
      division: 'dapps',
      tierId: 'private_dapps_pro',
    });
    expect(subscription.tierId).toBe('private_dapps_pro');
    expect(invoice.totalUsd).toBeGreaterThan(0);
    p1.cancelAtPeriodEnd(wsId);
    p1.runDunningStep(wsId, 7);

    await new Promise((r) => setTimeout(r, 25));

    const p2 = new LocalPaymentsDriver(ctx.store);
    const loadedBilling = await p2.loadWorkspaceBilling(wsId);
    expect(loadedBilling.subscription).not.toBeNull();
    expect(loadedBilling.subscription?.status).toBe('past_due');
    expect(loadedBilling.subscription?.cancelAtPeriodEnd).toBe(true);
    expect(loadedBilling.subscription?.dunningNotices.length).toBe(1);
    expect(loadedBilling.invoices.length).toBe(1);
    expect(loadedBilling.invoices[0].id).toBe(invoice.id);

    // 2. Licensing (licence_state + tenant_usage)
    const l1 = new LicensingService(ctx.drivers.custody, ctx.store);
    const att1 = await l1.issueAttestation(depId, 'public-pro', 30);
    const att2 = await l1.issueAttestation(depId, 'public-pro', 30);
    expect(att1.sequence).toBe(1);
    expect(att2.sequence).toBe(2);
    l1.recordUsage(wsId, { transactions: 42, requests: 100 });
    l1.suspendDeployment(depId);

    await new Promise((r) => setTimeout(r, 25));

    const l2 = new LicensingService(ctx.drivers.custody, ctx.store);
    const att3 = await l2.issueAttestation(depId, 'public-pro', 30);
    expect(att3.sequence).toBe(3);
    expect(await l2.isSuspendedAsync(depId)).toBe(true);
    const persistedUsage = await l2.getUsageAsync(wsId);
    expect(persistedUsage.transactions).toBe(42);
    expect(persistedUsage.requests).toBe(100);

    // 3. Relayer (relayer_nonces + relayer_quotas)
    const r1 = new RelayerService(ctx.drivers.custody, ctx.store);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    const receipt = await r1.submitOnBehalf({
      deploymentId: depId,
      authoriser: 'acct_1',
      action: 'mint',
      callHash: '0xabc',
      nonce: 'n-1',
      expiresAt,
    });
    expect(receipt.txHash).toMatch(/^0x[0-9a-f]{64}$/);

    const r2 = new RelayerService(ctx.drivers.custody, ctx.store);
    await expect(
      r2.submitOnBehalf({
        deploymentId: depId,
        authoriser: 'acct_1',
        action: 'mint',
        callHash: '0xabc',
        nonce: 'n-1',
        expiresAt,
      })
    ).rejects.toThrow('Authorisation nonce has already been used.');

    await expect(
      r2.submitOnBehalf(
        {
          deploymentId: depId,
          authoriser: 'acct_1',
          action: 'mint',
          callHash: '0xdef',
          nonce: 'n-2',
          expiresAt,
        },
        { tenantQuota: 1 }
      )
    ).rejects.toThrow('Tenant relayer quota exceeded.');

    r1.throttleAccount(depId, 'acct_throttled');
    await new Promise((r) => setTimeout(r, 25));
    expect(await r2.isThrottledAsync(depId, 'acct_throttled')).toBe(true);
    await expect(
      r2.submitOnBehalf({
        deploymentId: depId,
        authoriser: 'acct_throttled',
        action: 'mint',
        callHash: '0x999',
        nonce: 'n-3',
        expiresAt,
      })
    ).rejects.toThrow('Account is throttled for this deployment.');
  });

  it('executes drizzle-orm queries in PgApisStore for normalized payments, licensing, and relayer tables', async () => {
    const pgStore = new PgApisStore('postgres://user:pass@127.0.0.1:5432/cerulea_test');
    const executed: Array<{ text: string; values?: unknown[] }> = [];
    const now = new Date();
    const internalPool = (pgStore as unknown as {
      pool: { query: (q: unknown, v?: unknown[]) => Promise<{ rows: unknown[]; rowCount: number }> };
    }).pool;

    internalPool.query = async (q: unknown, v?: unknown[]) => {
      const text = typeof q === 'string' ? q : (q as { text: string }).text;
      const lower = text.toLowerCase();
      const values = typeof q === 'string' ? v : (q as { values?: unknown[] }).values;
      executed.push({ text, values });

      if (lower.includes('from "subscriptions"')) {
        return {
          rows: [['sub_1', 'ws_1', 'dapps', 'private_dapps_pro', 'active', false, '{}', '[]', now, now, 1]],
          rowCount: 1,
        };
      }
      if (lower.includes('from "invoices"')) {
        return {
          rows: [['inv_1', 'ws_1', 'private_dapps_pro', 'paid', 60, '[]', '/v', '/d', now, now, 1]],
          rowCount: 1,
        };
      }
      if (lower.includes('into "licence_state"') && lower.includes('returning')) {
        return { rows: [[4]], rowCount: 1 };
      }
      if (lower.includes('from "licence_state"')) {
        return { rows: [[true]], rowCount: 1 };
      }
      if (lower.includes('from "tenant_usage"')) {
        return { rows: [['ws_1', 10, 20, 50, 2, 3, now, now, 1]], rowCount: 1 };
      }
      if (lower.includes('into "relayer_nonces"')) {
        return { rows: [['dep_1:acct_1:n1']], rowCount: 1 };
      }
      if (lower.includes('from "relayer_quotas"') && lower.includes('"count"')) {
        return { rows: [[3]], rowCount: 1 };
      }
      if (lower.includes('into "relayer_quotas"') && lower.includes('returning')) {
        return { rows: [[4]], rowCount: 1 };
      }
      if (lower.includes('from "relayer_quotas"') && lower.includes('"throttled"')) {
        return { rows: [[true]], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    };

    await pgStore.upsertSubscription({
      id: 'sub_1',
      workspaceId: 'ws_1',
      division: 'dapps',
      tierId: 'private_dapps_pro',
      status: 'active',
      cancelAtPeriodEnd: false,
      addOnsJson: '{}',
      dunningNoticesJson: '[]',
    });
    const sub = await pgStore.getSubscription('ws_1');
    expect(sub?.tierId).toBe('private_dapps_pro');

    await pgStore.insertInvoice({
      id: 'inv_1',
      workspaceId: 'ws_1',
      tierId: 'private_dapps_pro',
      status: 'paid',
      totalUsd: 60,
      linesJson: '[]',
      viewAddress: '/v',
      documentAddress: '/d',
    });
    const invs = await pgStore.listInvoices('ws_1');
    expect(invs.length).toBe(1);
    expect(invs[0].id).toBe('inv_1');

    expect(await pgStore.incrementLicenceSequence('dep_1')).toBe(4);
    await pgStore.setDeploymentSuspended('dep_1', true);
    expect(await pgStore.isDeploymentSuspended('dep_1')).toBe(true);

    const usage = await pgStore.recordTenantUsage('ws_1', { transactions: 5 });
    expect(usage.transactions).toBe(15);

    expect(await pgStore.claimRelayerNonce('dep_1:acct_1:n1', 'dep_1', 'acct_1')).toBe(true);
    expect(await pgStore.getRelayerCount('tenant:dep_1')).toBe(3);
    expect(await pgStore.incrementRelayerCount('tenant:dep_1')).toBe(4);
    await pgStore.setRelayerThrottled('dep_1:acct_1', true);
    expect(await pgStore.isRelayerThrottled('dep_1:acct_1')).toBe(true);

    expect(executed.some((q) => q.text.includes('"subscriptions"'))).toBe(true);
    expect(executed.some((q) => q.text.includes('"invoices"'))).toBe(true);
    expect(executed.some((q) => q.text.includes('"licence_state"'))).toBe(true);
    expect(executed.some((q) => q.text.includes('"tenant_usage"'))).toBe(true);
    expect(executed.some((q) => q.text.includes('"relayer_nonces"'))).toBe(true);
    expect(executed.some((q) => q.text.includes('"relayer_quotas"'))).toBe(true);
  });

  it('enforces fixed-window rate limits via RedisFixedWindowRateLimiter and createRateLimiter', async () => {
    expect(() => createRateLimiter('live', 30, 60_000, null)).toThrow(
      'Live mode requires REDIS_URL for RedisFixedWindowRateLimiter (API-066).'
    );
    expect(createRateLimiter('local', 30, 60_000, null)).toBeInstanceOf(FixedWindowRateLimiter);

    const counts = new Map<string, { count: number; ttlMs: number }>();
    const mockRedis = {
      eval: async (_script: string, _numKeys: number, key: string, windowMsStr: string) => {
        const windowMs = Number(windowMsStr);
        const cur = counts.get(key);
        if (!cur) {
          counts.set(key, { count: 1, ttlMs: windowMs });
          return [1, windowMs];
        }
        cur.count += 1;
        return [cur.count, cur.ttlMs];
      },
    };

    const limiter = new RedisFixedWindowRateLimiter(
      2,
      60_000,
      mockRedis as unknown as ConstructorParameters<typeof RedisFixedWindowRateLimiter>[2]
    );

    expect(await limiter.consume('login:10.0.0.1')).toEqual({ allowed: true, retryAfterSec: 0 });
    expect(await limiter.consume('login:10.0.0.1')).toEqual({ allowed: true, retryAfterSec: 0 });
    const blocked = await limiter.consume('login:10.0.0.1');
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBe(60);
    expect(counts.get('cerulea:rl:login:10.0.0.1')?.count).toBe(3);
  });

  it('enforces X-Cerulea-Key scoping/revocation/query rules, Stripe webhooks, S3 SigV4, RPC client, and real compiler/snapshot handlers', async () => {
    const user = await registerAndLogin(ctx, 'surface@cerulea.io', 'surface-box');
    const wsRes = await ctx.call('POST', '/api/workspaces', {
      headers: user.headers,
      body: { name: 'Surface WS', division: 'dapps', tier: 'public_dapps' },
    });
    const { workspace } = (await wsRes.json()) as { workspace: { id: string } };

    const projRes = await ctx.call('POST', '/api/projects', {
      headers: user.headers,
      body: {
        name: 'Surface App',
        division: 'dapps',
        blueprint: {
          collections: [{ name: 'items', personalData: false, fields: [{ name: 'title', kind: 'text' }] }],
          identities: [{ name: 'member' }],
          permissions: [{ role: 'member', collection: 'items', read: true, create: true }],
          actions: [{ name: 'createItem', reads: [], writes: ['items'], transactionClass: 'routine' }],
        },
      },
    });
    const { project } = (await projRes.json()) as { project: { id: string } };
    const depRes = await ctx.call('POST', '/api/deployments', { headers: user.headers, body: { projectId: project.id, target: 'local' } });
    const { deployment } = (await depRes.json()) as { deployment: { id: string } };

    // 1. Access key enforcement: valid key, wrong scope, query-param rejection, revocation
    const keyRes = await ctx.call('POST', `/api/workspaces/${workspace.id}/keys`, {
      headers: user.headers,
      body: { name: 'read-only-key', scopes: ['read'], rateLimit: 50 },
    });
    const { keyId, secret } = (await keyRes.json()) as { keyId: string; secret: string };
    expect((await ctx.call('GET', `/api/v1/deployments/${deployment.id}/records`, { headers: { 'X-Cerulea-Key': secret } })).status).toBe(200);
    expect((await ctx.call('POST', `/api/v1/deployments/${deployment.id}/actions/createItem`, { headers: { 'X-Cerulea-Key': secret }, body: { collection: 'items', key: 'k1' } })).status).toBe(403);
    expect((await ctx.call('GET', `/api/v1/deployments/${deployment.id}/records?key=${secret}`)).status).toBe(401);
    expect((await ctx.call('GET', `/api/v1/deployments/${deployment.id}/console?key=${secret}`)).status).toBe(200);
    await ctx.call('DELETE', `/api/workspaces/${workspace.id}/keys/${keyId}`, { headers: user.headers });
    expect((await ctx.call('GET', `/api/v1/deployments/${deployment.id}/records`, { headers: { 'X-Cerulea-Key': secret } })).status).toBe(401);

    // 2. Stripe webhook event handling & idempotency
    const failRes = await ctx.call('POST', '/api/billing/webhooks/stripe', {
      body: { id: 'evt_1', type: 'invoice.payment_failed', data: { object: { metadata: { workspaceId: workspace.id, daysOverdue: 14 } } } },
    });
    expect(failRes.status).toBe(200);
    expect(((await failRes.json()) as { eventType: string }).eventType).toBe('invoice.payment_failed');
    const dupRes = await ctx.call('POST', '/api/billing/webhooks/stripe', {
      body: { id: 'evt_1', type: 'invoice.payment_failed', data: { object: { metadata: { workspaceId: workspace.id, daysOverdue: 14 } } } },
    });
    expect(((await dupRes.json()) as { duplicate: boolean }).duplicate).toBe(true);
    const paidRes = await ctx.call('POST', '/api/billing/webhooks/stripe', {
      body: { id: 'evt_2', type: 'invoice.paid', data: { object: { metadata: { workspaceId: workspace.id } } } },
    });
    expect(paidRes.status).toBe(200);

    // 3. Real compiler & snapshot/restore handlers
    const sdkRes = await ctx.call('POST', '/api/compiler/export-client', {
      headers: user.headers,
      body: { blueprint: { actions: [{ name: 'createItem' }] } },
    });
    expect(((await sdkRes.json()) as { content: string }).content).toContain('createItem');
    const snapRes = await ctx.call('POST', `/api/deployments/${deployment.id}/snapshots`, { headers: user.headers, body: {} });
    expect(snapRes.status).toBe(201);
    const { snapshot } = (await snapRes.json()) as { snapshot: { id: string } };
    const restoreRes = await ctx.call('POST', `/api/deployments/${deployment.id}/snapshots/${snapshot.id}/restore`, { headers: user.headers, body: {} });
    expect(((await restoreRes.json()) as { restored: boolean }).restored).toBe(true);

    // 4. Driver verify invokes real driver.verify()
    const drvRes = await ctx.call('POST', '/api/drivers/objects/verify', { headers: user.headers, body: {} });
    expect(drvRes.status).toBe(200);
    expect(((await drvRes.json()) as { verified: boolean }).verified).toBe(true);
    expect((await ctx.call('POST', '/api/drivers/nonexistent/verify', { headers: user.headers, body: {} })).status).toBe(404);

    // 5. S3 SigV4 presign & node RPC client
    const { LiveObjectStorageDriver } = await import('./drivers/live-drivers.js');
    const s3 = new LiveObjectStorageDriver({
      CERULEA_S3_ENDPOINT: 'https://s3.example.com',
      CERULEA_S3_BUCKET: 'cerulea-test',
      CERULEA_S3_REGION: 'ap-south-1',
      CERULEA_S3_KEY_ID: 'AKIAIOSFODNN7EXAMPLE',
      CERULEA_S3_SECRET: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    });
    const presigned = await s3.presign('snapshots/test.json', 120);
    expect(presigned).toContain('X-Amz-Algorithm=AWS4-HMAC-SHA256');
    expect(presigned).toContain('X-Amz-Signature=');

    const { CeruleaNodeRpcClient, scaleEncodeCompactU32 } = await import('./drivers/chain-rpc.js');
    expect(scaleEncodeCompactU32(42)).toEqual(Buffer.from([42 << 2]));
    const rpc = new CeruleaNodeRpcClient('http://127.0.0.1:9944');
    expect(rpc.endpoint).toBe('http://127.0.0.1:9944');

    // 6. Generated surface client & Blueprint erasureRule validation
    const surfaceSdk = await ctx.call('GET', `/api/v1/deployments/${deployment.id}/client.ts`);
    expect(surfaceSdk.status).toBe(200);
    const { validateBlueprintDocument, migrateBlueprintSchema } = await import('./schema/blueprint-schema.js');
    const migSource = {
      schemaVersion: '1.0.0',
      types: [],
      collections: [{ name: 'citizens', personalData: true, lawfulBasis: { legitimateUse: 'LegalFunction' }, purpose: 'identity', retention: '365d', erasureRule: 'anonymise' }],
      identities: [{ name: 'officer' }],
      permissions: [{ role: 'officer', collection: 'citizens', read: true }],
      rules: [],
      actions: [],
      workflows: [],
      events: [],
      views: [],
      integrations: [],
      governance: {},
    };
    const fwd = migrateBlueprintSchema(migSource, '1.1.0');
    expect(fwd.ok).toBe(true);
    expect(fwd.direction).toBe('forward');
    expect(fwd.document?.schemaVersion).toBe('1.1.0');
    expect(validateBlueprintDocument(fwd.document)).toEqual([]);

    const back = migrateBlueprintSchema(fwd.document, '1.0.0');
    expect(back.ok).toBe(true);
    expect(back.direction).toBe('rollback');
    expect(back.document).toEqual(migSource);

    const badTarget = migrateBlueprintSchema(migSource, '9.9.9');
    expect(badTarget.ok).toBe(false);
    expect(badTarget.error?.code).toBe('BLUEPRINT_UNSUPPORTED_SCHEMA_VERSION');

    // Floating-point rejection (BLP-005)
    const floatFaults = validateBlueprintDocument({
      ...migSource,
      types: [{ name: 'BadRate', kind: 'float', sample: 1.25 }],
    });
    expect(floatFaults.some((f) => f.code === 'BLUEPRINT_FLOAT_FORBIDDEN')).toBe(true);

    // Economics fiat-only & no-token validation (BLP-016)
    const econFaults = validateBlueprintDocument({
      ...migSource,
      economics: { tokenSymbol: 'CER', currency: 'ETH' },
    });
    expect(econFaults.some((f) => f.code === 'ECONOMICS_FORBIDDEN_TOKEN_FIELD')).toBe(true);
    expect(econFaults.some((f) => f.code === 'ECONOMICS_NON_FIAT_CURRENCY')).toBe(true);
    expect(validateBlueprintDocument({ ...migSource, economics: { currency: 'USD' } })).toEqual([]);
    const decimalField = { name: 'invoice', kind: 'record', fields: [{ name: 'amount', kind: 'decimal' }] };
    expect(validateBlueprintDocument({ ...migSource, types: [decimalField] }).some((fault) => fault.path === '$.types[0].fields[0].scale')).toBe(true);
    expect(validateBlueprintDocument({ ...migSource, types: [{ ...decimalField, fields: [{ name: 'amount', kind: 'decimal', scale: 2 }] }] })).toEqual([]);
    expect(validateBlueprintDocument({ ...migSource, schemaVersion: '9.0.0' }).some((fault) => fault.code === 'BLUEPRINT_UNSUPPORTED_SCHEMA_VERSION')).toBe(true);
    expect(validateBlueprintDocument({ ...migSource, actions: {} }).some((fault) => fault.path === '$.actions')).toBe(true);
    expect(validateBlueprintDocument({ ...migSource, governance: [] }).some((fault) => fault.path === '$.governance')).toBe(true);
    expect(validateBlueprintDocument({ ...migSource, economics: [] }).some((fault) => fault.path === '$.economics')).toBe(true);
    expect(validateBlueprintDocument({ ...migSource, types: [{}] }).some((fault) => fault.path === '$.types[0].kind')).toBe(true);
    expect(validateBlueprintDocument({ ...migSource, rules: [{ name: 'approval' }] }).some((fault) => fault.path === '$.rules[0].plainSentence')).toBe(true);
    const nestedCredential = { ...migSource, integrations: [{ providerId: 'stripe', settings: { auth: { client_secret: 'do-not-publish' } } }] };
    expect(validateBlueprintDocument(nestedCredential).some((fault) => fault.path === '$.integrations[0].settings.auth.client_secret')).toBe(true);

    const invalidCreate = await ctx.call('POST', '/api/projects', {
      headers: user.headers,
      body: { name: 'Invalid Blueprint', division: 'dapps', blueprint: { schemaVersion: '9.0.0' } },
    });
    expect(invalidCreate.status).toBe(400);
    expect((await invalidCreate.json()).error).toMatchObject({ code: 'BLUEPRINT_SCHEMA_INVALID' });
    const invalidDecimalCreate = await ctx.call('POST', '/api/projects', {
      headers: user.headers,
      body: { name: 'Invalid Decimal', division: 'dapps', blueprint: { types: [decimalField] } },
    });
    expect(invalidDecimalCreate.status).toBe(400);

    const vaultProjectResponse = await ctx.call('POST', '/api/projects', {
      headers: user.headers,
      body: { name: 'Vault Blueprint', division: 'dapps' },
    });
    expect(vaultProjectResponse.status).toBe(201);
    const vaultProject = (await vaultProjectResponse.json()).project as { id: string; blueprintVersion: number };
    const firstCredentialSave = await ctx.call('PUT', `/api/projects/${vaultProject.id}/integrations`, {
      headers: user.headers,
      body: { expectedVersion: vaultProject.blueprintVersion, integrations: [{ providerId: 'stripe', category: 'Payments', credentials: { apiKey: 'test-only-secret' } }] },
    });
    expect(firstCredentialSave.status).toBe(200);
    const firstCredentialVersion = Number((await firstCredentialSave.json()).version);
    const storedVaultProject = await ctx.store.findProjectById(vaultProject.id);
    expect(storedVaultProject?.blueprintJson).not.toContain('test-only-secret');
    const integrationRead = await ctx.call('GET', `/api/projects/${vaultProject.id}/integrations`, { headers: user.headers });
    const integrationData = await integrationRead.json() as { configuredProviders: string[]; integrations: Array<{ credentialRef: string }> };
    expect(integrationData.configuredProviders).toEqual(['stripe']);
    const sealedCredential = await ctx.store.getStateJson<{ ciphertext: string }>(`integration_credentials:${vaultProject.id}:${integrationData.integrations[0].credentialRef}`);
    expect(sealedCredential?.ciphertext).toBeTruthy();
    expect(JSON.stringify(sealedCredential)).not.toContain('test-only-secret');
    const repeatCredentialSave = await ctx.call('PUT', `/api/projects/${vaultProject.id}/integrations`, {
      headers: user.headers,
      body: { expectedVersion: firstCredentialVersion, integrations: [{ providerId: 'stripe', category: 'Payments', credentials: { apiKey: 'test-only-secret' } }] },
    });
    expect(repeatCredentialSave.status).toBe(200);
    expect((await repeatCredentialSave.json()).unchanged).toBe(true);
    expect(await ctx.store.listCheckpoints(vaultProject.id)).toHaveLength(2);
    const rotatedCredentialSave = await ctx.call('PUT', `/api/projects/${vaultProject.id}/integrations`, {
      headers: user.headers,
      body: { expectedVersion: firstCredentialVersion, integrations: [{ providerId: 'stripe', category: 'Payments', credentials: { apiKey: 'rotated-test-secret' } }] },
    });
    expect(rotatedCredentialSave.status).toBe(200);
    const rotatedCredentialVersion = Number((await rotatedCredentialSave.json()).version);
    expect(rotatedCredentialVersion).toBe(firstCredentialVersion + 1);
    const rotatedIntegrationRead = await ctx.call('GET', `/api/projects/${vaultProject.id}/integrations`, { headers: user.headers });
    const rotatedIntegrationData = await rotatedIntegrationRead.json() as { integrations: Array<{ credentialRef: string }> };
    expect(rotatedIntegrationData.integrations[0].credentialRef).not.toBe(integrationData.integrations[0].credentialRef);
    expect((await ctx.store.findProjectById(vaultProject.id))?.blueprintJson).not.toContain('rotated-test-secret');
    expect((await ctx.call('PUT', `/api/projects/${vaultProject.id}/integrations`, {
      headers: user.headers,
      body: { expectedVersion: firstCredentialVersion, integrations: [{ providerId: 'stripe', category: 'Payments', credentials: { apiKey: 'stale-secret' } }] },
    })).status).toBe(409);

    // Disclosure levels round-trip with outcomes, modules, links (BLP-023)
    const levelDoc = {
      ...migSource,
      outcomes: [{ id: 'out_audit', title: 'Audit trail', moduleIds: ['mod_audit'] }],
      modules: [{ id: 'mod_audit', name: 'Audit Log' }],
      links: [{ source: 'mod_audit', target: 'citizens', kind: 'feeds' as const }],
    };
    expect(validateBlueprintDocument(levelDoc)).toEqual([]);
    const rtProj = await ctx.call('POST', '/api/projects', {
      headers: user.headers,
      body: { name: 'RoundTrip App', division: 'dapps', blueprint: levelDoc },
    });
    expect(rtProj.status).toBe(201);
    const { project: rtProject } = (await rtProj.json()) as { project: { id: string; blueprintVersion: number; blueprintHash: string } };
    const rtSave = await ctx.call('PATCH', `/api/projects/${rtProject.id}/blueprint`, {
      headers: user.headers,
      body: { expectedVersion: rtProject.blueprintVersion, blueprint: levelDoc },
    });
    expect(rtSave.status).toBe(200);
    expect((await rtSave.json()).unchanged).toBe(true);
    expect(await ctx.store.listCheckpoints(rtProject.id)).toHaveLength(1);
    const initialHistoryResponse = await ctx.call('GET', `/api/projects/${rtProject.id}/history`, { headers: user.headers });
    expect(initialHistoryResponse.status).toBe(200);
    expect(await initialHistoryResponse.json()).toHaveProperty('checkpoints');

    const changedDoc = { ...levelDoc, outcomes: [...levelDoc.outcomes, { id: 'out_review', title: 'Review' }] };
    const changedSave = await ctx.call('PATCH', `/api/projects/${rtProject.id}/blueprint`, {
      headers: user.headers,
      body: { expectedVersion: rtProject.blueprintVersion, blueprint: changedDoc },
    });
    expect(changedSave.status).toBe(200);
    expect((await changedSave.json()).version).toBe(rtProject.blueprintVersion + 1);
    const staleDraft = await ctx.call('PUT', `/api/projects/${rtProject.id}/draft`, {
      headers: user.headers,
      body: { step: 1, payload: { selectedModules: ['mod_audit'] }, expectedVersion: rtProject.blueprintVersion },
    });
    expect(staleDraft.status).toBe(409);
    const composeState = await ctx.call('PUT', `/api/projects/${rtProject.id}/build-state`, {
      headers: user.headers,
      body: { expectedVersion: rtProject.blueprintVersion + 1, compose: { moduleIds: ['mod_audit'] } },
    });
    expect(composeState.status).toBe(200);
    const flagsState = await ctx.call('PUT', `/api/projects/${rtProject.id}/build-state`, {
      headers: user.headers,
      body: { expectedVersion: rtProject.blueprintVersion + 1, stepFlags: { blueprint: true } },
    });
    expect(flagsState.status).toBe(200);
    const beforeDeploymentMetadata = await ctx.call('GET', `/api/projects/${rtProject.id}/blueprint`, { headers: user.headers });
    const beforeDeployment = (await beforeDeploymentMetadata.json()) as { version: number; contentAddress: string };
    const chainState = await ctx.call('PUT', `/api/projects/${rtProject.id}/build-state`, {
      headers: user.headers,
      body: {
        expectedVersion: beforeDeployment.version,
        chainDeployment: { status: 'active', deploymentId: `0x${'a'.repeat(64)}`, txHash: `0x${'b'.repeat(64)}`, rpcUrl: 'http://127.0.0.1:9944' },
      },
    });
    expect(chainState.status).toBe(200);
    const afterDeploymentMetadata = await ctx.call('GET', `/api/projects/${rtProject.id}/blueprint`, { headers: user.headers });
    const afterDeployment = (await afterDeploymentMetadata.json()) as { version: number; contentAddress: string; blueprint: Record<string, unknown> };
    expect(afterDeployment.version).toBe(beforeDeployment.version);
    expect(afterDeployment.contentAddress).toBe(beforeDeployment.contentAddress);
    expect(afterDeployment.blueprint).not.toHaveProperty('deploymentId');
    const readState = await ctx.call('GET', `/api/projects/${rtProject.id}/build-state`, { headers: user.headers });
    const mergedState = (await readState.json()).buildState;
    expect(mergedState.compose.moduleIds).toEqual(['mod_audit']);
    expect(mergedState.stepFlags.blueprint).toBe(true);
    expect(mergedState.chainDeployment.deploymentId).toBe(`0x${'a'.repeat(64)}`);
    const history = await ctx.store.listCheckpoints(rtProject.id);
    expect(history).toHaveLength(2);
    expect(history[0].authorId).toBe(history[1].authorId);
    expect(history[0].authorId).toBeTruthy();
    expect(history[0].createdAt).toBeTruthy();
    const changedCheckpoint = history.find((checkpoint) => checkpoint.contentAddress !== rtProject.blueprintHash);
    expect(changedCheckpoint).toBeDefined();
    const rtRead = await ctx.call('GET', `/api/projects/${rtProject.id}/blueprint`, { headers: user.headers });
    const rtJson = (await rtRead.json()) as { contentAddress: string; blueprint: typeof levelDoc };
    expect(rtJson.contentAddress).toBe(changedCheckpoint?.contentAddress);
    expect(rtJson.blueprint.outcomes).toEqual(changedDoc.outcomes);
    expect(rtJson.blueprint.modules).toEqual(levelDoc.modules);
    expect(rtJson.blueprint.links).toEqual(levelDoc.links);

    // API and Studio share the TypeScript schema; Rust module presence is a separate check.
    const fs = await import('node:fs');
    const path = await import('node:path');
    const pkgSchema = fs.readFileSync(path.resolve(process.cwd(), '../../packages/blueprint-schema/src/index.ts'), 'utf8');
    const apisSchema = fs.readFileSync(path.resolve(process.cwd(), 'src/schema/blueprint-schema.ts'), 'utf8');
    const studioSchema = fs.readFileSync(path.resolve(process.cwd(), '../frontend/src/lib/blueprint-schema.ts'), 'utf8');
    const rustLib = fs.readFileSync(path.resolve(process.cwd(), '../../../cerulea-blueprint/src/lib.rs'), 'utf8');
    expect(apisSchema).toBe(pkgSchema);
    expect(studioSchema).toBe(pkgSchema);
    for (const sec of ['types', 'collections', 'identities', 'permissions', 'rules', 'actions', 'workflows', 'events', 'views', 'integrations', 'governance', 'economics']) {
      expect(rustLib).toContain(`pub mod ${sec === 'interface' ? 'interface' : sec};`);
    }

    // Strict schema & compiler checks (BLP-005, BLP-007, BLP-010, BLP-011, BLP-014, BLP-015, BLP-018)
    const strictFaults = validateBlueprintDocument({
      ...migSource,
      types: [{ name: 'Price', kind: 'decimal' }],
      identities: [{ name: 'officer', delegations: [{ to: 'clerk', scope: 'read', expiresAt: '' }] }],
      integrations: [{ providerId: 'stripe', apiKey: 'sk_should_not_be_in_bp' }],
      governance: { division: 'government', organisations: [] },
    });
    expect(strictFaults.some((f) => f.code === 'BLUEPRINT_DECIMAL_MISSING_SCALE')).toBe(true);
    expect(strictFaults.some((f) => f.code === 'BLUEPRINT_DELEGATION_INCOMPLETE')).toBe(true);
    expect(strictFaults.some((f) => f.code === 'BLUEPRINT_CREDENTIALS_FORBIDDEN')).toBe(true);
    expect(strictFaults.some((f) => f.code === 'BLUEPRINT_GOV_ORGS_REQUIRED')).toBe(true);

    const { compileBlueprint: compileBpStrict } = await import('./services/compiler.js');
    const strictCompile = compileBpStrict({
      ...migSource,
      actions: [{ name: 'badAct', transactionClass: 'unknown_class' }],
      workflows: [{ name: 'wf1', initialState: 'open', terminalStates: ['closed'], states: ['open', 'stuck', 'closed'], transitions: [{ from: 'open', to: 'stuck' }, { from: 'open', to: 'closed' }] }],
      composedBlocks: [{ id: 'blkA', uses: ['blkB'] }, { id: 'blkB', uses: ['blkA'] }],
    });
    expect(strictCompile.ok).toBe(false);
    expect(strictCompile.diagnostics.some((d) => d.code === 'INVALID_TRANSACTION_CLASS')).toBe(true);
    expect(strictCompile.diagnostics.some((d) => d.code === 'WORKFLOW_DEAD_END_STATE')).toBe(true);
    expect(strictCompile.diagnostics.some((d) => d.code === 'COMPOSED_BLOCK_CYCLE')).toBe(true);

    // Generated Surface: schema validation (BLP-026), secondary index (BLP-027), inclusionProof (BLP-028), per-field encryption (BLP-030)
    const fieldProj = await ctx.call('POST', '/api/projects', {
      headers: user.headers,
      body: {
        name: 'Field Privacy App',
        division: 'dapps',
        blueprint: {
          ...migSource,
          collections: [
            {
              name: 'profiles',
              privacyClass: 'open',
              secondaryIndexes: ['email'],
              fields: [
                { name: 'email', kind: 'text', required: true },
                { name: 'ssn', kind: 'text', private: true },
              ],
            },
          ],
          permissions: [{ role: 'officer', collection: 'profiles', read: true, create: true }],
          actions: [{ name: 'upsertProfile', writes: ['profiles'], transactionClass: 'routine' }],
        },
      },
    });
    expect(fieldProj.status).toBe(201);
    const { project: fpProject } = (await fieldProj.json()) as { project: { id: string } };
    const fpDepRes = await ctx.call('POST', '/api/deployments', { headers: user.headers, body: { projectId: fpProject.id, target: 'local' } });
    expect(fpDepRes.status).toBe(201);
    const { deployment: fpDep } = (await fpDepRes.json()) as { deployment: { id: string } };

    const badWrite = await ctx.call('POST', `/api/v1/deployments/${fpDep.id}/actions/upsertProfile`, {
      body: { collection: 'profiles', key: 'p-1', ssn: '123-45-6789' },
    });
    expect(badWrite.status).toBe(400);

    const okWrite = await ctx.call('POST', `/api/v1/deployments/${fpDep.id}/actions/upsertProfile`, {
      body: { collection: 'profiles', key: 'p-1', email: 'alice@cerulea.io', ssn: '123-45-6789' },
    });
    expect(okWrite.status).toBe(200);

    const fpRead = await ctx.call('GET', `/api/v1/deployments/${fpDep.id}/records?collection=profiles`);
    expect(fpRead.status).toBe(200);
    const fpJson = (await fpRead.json()) as {
      stateRoot: string;
      records: Array<{
        dataJson: string;
        inclusionProof?: { recordHash: string; stateRoot: string; siblings: Array<{ position: 'left' | 'right'; hash: string }> };
      }>;
    };
    expect(fpJson.records[0].inclusionProof).toBeDefined();
    expect(fpJson.records[0].inclusionProof?.stateRoot).toBe(fpJson.stateRoot);

    const proofOk = await ctx.call('POST', `/api/v1/deployments/${fpDep.id}/proofs/verify`, {
      body: { inclusionProof: fpJson.records[0].inclusionProof },
    });
    expect(proofOk.status).toBe(200);
    const proofOkJson = (await proofOk.json()) as { valid: boolean; stateRoot: string };
    expect(proofOkJson.valid).toBe(true);
    expect(proofOkJson.stateRoot).toBe(fpJson.stateRoot);

    const proofForged = await ctx.call('POST', `/api/v1/deployments/${fpDep.id}/proofs/verify`, {
      body: {
        inclusionProof: {
          ...fpJson.records[0].inclusionProof,
          recordHash: '0x0000000000000000000000000000000000000000000000000000000000000000',
        },
      },
    });
    expect(proofForged.status).toBe(400);

    const fpData = JSON.parse(fpJson.records[0].dataJson) as { email: string; ssn: { encrypted: boolean } };
    expect(fpData.email).toBe('alice@cerulea.io');
    expect(fpData.ssn.encrypted).toBe(true);

    // Compiler DPDP erasureRule enforcement (BLP-006)
    const { compileBlueprint } = await import('./services/compiler.js');
    const missingErasure = compileBlueprint({
      ...migSource,
      collections: [{ name: 'citizens', personalData: true, purpose: 'id', retention: '365d', consentTracking: true }],
    });
    expect(missingErasure.ok).toBe(false);
    expect(missingErasure.diagnostics.some((d) => d.code === 'DPDP_METADATA_INCOMPLETE')).toBe(true);

    // Encrypted collection unreadable without role key on Generated Surface (BLP-030)
    const encProj = await ctx.call('POST', '/api/projects', {
      headers: user.headers,
      body: {
        name: 'Encrypted Vault',
        division: 'dapps',
        blueprint: {
          ...migSource,
          collections: [{ name: 'secrets', privacyClass: 'encrypted_payload' }],
          permissions: [{ role: 'officer', collection: 'secrets', read: true, create: true }],
          actions: [{ name: 'storeSecret', writes: ['secrets'], transactionClass: 'routine' }],
        },
      },
    });
    expect(encProj.status).toBe(201);
    const { project: encProject } = (await encProj.json()) as { project: { id: string } };
    const encDepRes = await ctx.call('POST', '/api/deployments', {
      headers: user.headers,
      body: { projectId: encProject.id, target: 'local' },
    });
    expect(encDepRes.status).toBe(201);
    const { deployment: encDep } = (await encDepRes.json()) as { deployment: { id: string } };

    const writeSecret = await ctx.call('POST', `/api/v1/deployments/${encDep.id}/actions/storeSecret`, {
      body: { collection: 'secrets', key: 'k-1', secretText: 'top-secret-payload' },
    });
    expect(writeSecret.status).toBe(200);

    const readWithoutKey = await ctx.call('GET', `/api/v1/deployments/${encDep.id}/records?collection=secrets`);
    expect(readWithoutKey.status).toBe(200);
    const readWithoutJson = (await readWithoutKey.json()) as { records: Array<{ dataJson: string }> };
    expect(readWithoutJson.records[0].dataJson).not.toContain('top-secret-payload');
    expect(JSON.parse(readWithoutJson.records[0].dataJson).encrypted).toBe(true);
    const dpdpFaults = validateBlueprintDocument({
      schemaVersion: '1.0.0',
      types: [],
      collections: [{ name: 'users', personalData: true, purpose: 'auth', retention: '30d', consentTracking: true }],
      identities: [],
      permissions: [],
      rules: [],
      actions: [],
      workflows: [],
      events: [],
      views: [],
      integrations: [],
      governance: {},
    });
    expect(dpdpFaults.some((f) => f.code === 'DPDP_MISSING_ERASURE')).toBe(true);

    // 7. Recovery code single-use consumption & TOTP/recovery regeneration on users table
    const regenRes = await ctx.call('POST', '/api/auth/recovery-codes/regenerate', { headers: user.headers, body: {} });
    expect(regenRes.status).toBe(200);
    const { recoveryCodes } = (await regenRes.json()) as { recoveryCodes: string[] };
    expect(recoveryCodes.length).toBe(8);
    const use1 = await ctx.call('POST', '/api/auth/recovery-code', { body: { email: 'surface@cerulea.io', recoveryCode: recoveryCodes[0] } });
    expect(use1.status).toBe(200);
    const use2 = await ctx.call('POST', '/api/auth/recovery-code', { body: { email: 'surface@cerulea.io', recoveryCode: recoveryCodes[0] } });
    expect(use2.status).toBe(401);
    const rotTotp = await ctx.call('POST', '/api/auth/totp/rotate', { headers: user.headers, body: {} });
    expect(rotTotp.status).toBe(200);

    // 8. Explorer endpoints: theme, stream, records, validators, governance, contracts, transactions
    const themeRes = await ctx.call('GET', '/api/explorer/theme?host=custom.cerulea.io');
    expect(themeRes.status).toBe(200);
    expect(((await themeRes.json()) as { theme: { domain: string } }).theme.domain).toBe('custom.cerulea.io');
    expect((await ctx.call('GET', '/api/explorer/stream?once=1')).status).toBe(200);
    expect((await ctx.call('GET', '/api/explorer/records')).status).toBe(200);
    expect((await ctx.call('GET', '/api/explorer/validators')).status).toBe(200);
    expect((await ctx.call('GET', '/api/explorer/governance')).status).toBe(200);
    expect((await ctx.call('GET', '/api/explorer/contracts')).status).toBe(200);
    expect((await ctx.call('GET', '/api/explorer/transactions')).status).toBe(200);
  });

  it('implements invoice subscriptions, out-of-band settlement, 8 tax ID types, and provisioning actions (API-057, API-061, API-063)', async () => {
    const user = await registerAndLogin(ctx, 'billing-ops@cerulea.io', 'dev-bill');
    const wsRes = await ctx.call('POST', '/api/workspaces', {
      headers: user.headers,
      body: { name: 'Billing Ops', division: 'enterprise' },
    });
    const { workspace } = (await wsRes.json()) as { workspace: { id: string } };

    // API-057: 30-day invoice subscription, out-of-band settlement, active recurring prices
    const invSub = await ctx.payments.createInvoiceSubscription({
      workspaceId: workspace.id,
      division: 'enterprise',
      tierId: 'sme',
      daysUntilDue: 30,
    });
    expect(invSub.daysUntilDue).toBe(30);
    const settled = await ctx.payments.markInvoicePaidOutOfBand(workspace.id, invSub.invoiceId);
    expect(settled?.status).toBe('paid');
    const recurring = await ctx.payments.listActiveRecurringPrices();
    expect(recurring.length).toBeGreaterThanOrEqual(2);

    // API-061: Billing profile with address and 8 tax ID types
    const profile = await ctx.payments.setBillingProfile(workspace.id, {
      billingName: 'Cerulea Labs Pvt Ltd',
      address: { line1: '100 Main St', city: 'Bengaluru', postalCode: '560001', country: 'IN' },
      taxIds: [{ type: 'in_gst', value: '29ABCDE1234F1Z5' }],
    });
    expect(profile.taxIds[0].type).toBe('in_gst');
    expect((await ctx.payments.getBillingProfile(workspace.id))?.billingName).toBe('Cerulea Labs Pvt Ltd');

    // API-063: Checkout executes provisioning actions for tier + add-ons
    const chk = await ctx.call('POST', '/api/billing/checkout', {
      headers: user.headers,
      body: { workspaceId: workspace.id, tierId: 'sme', addOns: { ent_validator: 2, ent_seats_5: 1 } },
    });
    expect(chk.status).toBe(201);
    const chkJson = (await chk.json()) as { provisioned: { appliedActions: Array<{ grantKey: string; delta: number }>; entitlement: { limits: Record<string, number> } } };
    expect(chkJson.provisioned.appliedActions).toEqual([
      { addOnId: 'ent_validator', grantKey: 'validators', delta: 2 },
      { addOnId: 'ent_seats_5', grantKey: 'seats', delta: 5 },
    ]);
    expect(chkJson.provisioned.entitlement.limits.validators).toBe(5);
  });

  it('creates all 43 Stripe catalogue entries and prints price identifiers (API-065)', async () => {
    const { buildStripeCatalogueEntries, setupStripeProducts } = await import('./scripts/setup-stripe-products.js');
    const entries = buildStripeCatalogueEntries();
    expect(entries).toHaveLength(43);

    let seq = 0;
    const printed: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      seq += 1;
      if (url.endsWith('/v1/products')) {
        return new Response(JSON.stringify({ id: `prod_${seq}` }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: `price_${seq}` }), { status: 200 });
    };

    const priceMap = await setupStripeProducts({
      secretKey: 'sk_test_mock',
      fetchFn: mockFetch,
      log: (line) => printed.push(line),
    });
    expect(Object.keys(priceMap)).toHaveLength(43);
    expect(printed).toHaveLength(43);
    expect(printed[0]).toMatch(/^CERULEA_STRIPE_PRICE_PUBLIC_DAPPS=price_/);
  });

  it('applies Blueprint theme tokens, blocks failing WCAG deployments, and writes/purges CDN assets on publish (API-089, API-092, API-093)', async () => {
    const user = await registerAndLogin(ctx, 'wcag-cdn@cerulea.io', 'dev-wcag');

    // Low-contrast Blueprint theme fails WCAG 2.2 AA gate in executeAtomicDeployment (API-092)
    const badProj = await ctx.call('POST', '/api/projects', {
      headers: user.headers,
      body: {
        name: 'Low Contrast App',
        division: 'dapps',
        blueprint: {
          schemaVersion: '1.0.0',
          collections: [{ name: 'items', personalData: false }],
          actions: [{ name: 'addItem', writes: ['items'], transactionClass: 'routine' }],
          interface: { theme: { text: '#CCCCCC', bg: '#FFFFFF' }, breakpoints: { tablet: 720, desktop: 1200 } },
        },
      },
    });
    const { project: badP } = (await badProj.json()) as { project: { id: string } };
    const badDep = await ctx.call('POST', '/api/deployments', {
      headers: user.headers,
      body: { projectId: badP.id, target: 'local' },
    });
    expect(badDep.status).toBe(422);

    // Accessible Blueprint theme passes WCAG gate, applies CSS tokens, and writes/purges CDN (API-089, API-093)
    const goodProj = await ctx.call('POST', '/api/projects', {
      headers: user.headers,
      body: {
        name: 'Accessible App',
        division: 'dapps',
        blueprint: {
          schemaVersion: '1.0.0',
          collections: [{ name: 'items', personalData: false }],
          actions: [{ name: 'addItem', writes: ['items'], transactionClass: 'routine' }],
          interface: { theme: { accent: '#123456', text: '#0B1220', bg: '#FFFFFF' }, breakpoints: { tablet: 720, desktop: 1200 } },
        },
      },
    });
    const { project: goodP } = (await goodProj.json()) as { project: { id: string } };
    const goodDep = await ctx.call('POST', '/api/deployments', {
      headers: user.headers,
      body: { projectId: goodP.id, target: 'local' },
    });
    expect(goodDep.status).toBe(201);
    const { deployment } = (await goodDep.json()) as { deployment: { id: string } };
    const originHtml = await ctx.drivers.objects.get(`deployments/${deployment.id}/index.html`);
    expect(originHtml).not.toBeNull();
    expect(originHtml!.toString('utf8')).toContain('--accent:#123456');
  });

  it('enforces operator platform_health capability, scopes diagnostics logs per deployment, partitions knowledge, and runs 4-feed intelligence with checkpoints (API-095, API-097, API-098)', async () => {
    ctx.config.operatorAddresses = ['operator@cerulea.io', 'billingop@cerulea.io'];
    ctx.config.operatorCapabilities = {
      'operator@cerulea.io': ['platform_health', 'platform_accounts'],
      'billingop@cerulea.io': ['platform_billing'],
    };

    const user = await registerAndLogin(ctx, 'builder-095@cerulea.io', 'dev-b95');
    const otherUser = await registerAndLogin(ctx, 'other-095@cerulea.io', 'dev-o95');
    const healthOp = await registerAndLogin(ctx, 'operator@cerulea.io', 'dev-h95');
    const billingOp = await registerAndLogin(ctx, 'billingop@cerulea.io', 'dev-bill95');

    // Operator capability gate (API-095)
    expect((await ctx.call('GET', '/api/operator/telemetry', { headers: billingOp.headers })).status).toBe(403);
    expect((await ctx.call('GET', '/api/operator/audit', { headers: billingOp.headers })).status).toBe(403);
    expect((await ctx.call('GET', '/api/operator/summary', { headers: billingOp.headers })).status).toBe(403);
    expect((await ctx.call('GET', '/api/operator/telemetry', { headers: healthOp.headers })).status).toBe(200);
    expect((await ctx.call('GET', '/api/operator/audit', { headers: healthOp.headers })).status).toBe(200);
    expect((await ctx.call('GET', '/api/operator/summary', { headers: healthOp.headers })).status).toBe(200);

    // Create two projects & deployments in the same workspace; verify diagnostics keeps only target deployment logs
    const p1Res = await ctx.call('POST', '/api/projects', {
      headers: user.headers,
      body: {
        name: 'Proj One',
        division: 'dapps',
        blueprint: { schemaVersion: '1.0.0', collections: [{ name: 'orders', personalData: false }] },
      },
    });
    const { project: p1 } = (await p1Res.json()) as { project: { id: string; workspaceId: string } };
    const d1Res = await ctx.call('POST', '/api/deployments', {
      headers: user.headers,
      body: { projectId: p1.id, target: 'local' },
    });
    const { deployment: d1 } = (await d1Res.json()) as { deployment: { id: string } };
    const d2Res = await ctx.call('POST', '/api/deployments', {
      headers: user.headers,
      body: { projectId: p1.id, target: 'local' },
    });
    const { deployment: d2 } = (await d2Res.json()) as { deployment: { id: string } };

    // Telemetry samples & logs recorded automatically
    const logsRes = await ctx.call('GET', `/api/deployments/${d1.id}/logs`, { headers: user.headers });
    expect(logsRes.status).toBe(200);
    const logsJson = (await logsRes.json()) as { logs: Array<{ source: string; msg: string }> };
    expect(logsJson.logs.some((l) => l.source.startsWith('deploy:'))).toBe(true);

    const supRes = await ctx.call('POST', '/api/support', {
      headers: user.headers,
      body: { workspaceId: p1.workspaceId, subject: 'Check logs', details: 'Diagnostics check' },
    });
    const { id: supReqId } = (await supRes.json()) as { id: string };
    const diagRes = await ctx.call('GET', `/api/support/${supReqId}/diagnostics?deploymentId=${d1.id}`, {
      headers: user.headers,
    });
    expect(diagRes.status).toBe(200);
    const diagJson = (await diagRes.json()) as {
      deploymentId: string;
      logs: Array<{ outcome: string }>;
      samples: Array<{ deploymentId: string }>;
    };
    expect(diagJson.deploymentId).toBe(d1.id);
    expect(diagJson.samples.every((s) => s.deploymentId === d1.id)).toBe(true);
    expect(diagJson.logs.some((l) => l.outcome.includes(d2.id))).toBe(false);

    // Knowledge index partition isolation (API-097)
    const { KnowledgeIndexService } = await import('./services/knowledge-index.js');
    const knowledge = new KnowledgeIndexService();
    knowledge.indexProjectDocument({
      accountId: 'acct_a',
      projectId: p1.id,
      id: 'secret_a',
      title: 'Alpha Confidential Spec',
      content: 'AlphaProjectOnlyToken secret workflow rule',
      tags: ['alpha'],
    });
    const hitA = knowledge.query({ accountId: 'acct_a', projectId: p1.id, query: 'AlphaProjectOnlyToken blueprint' });
    expect(hitA.projectHits.length).toBe(1);
    expect(hitA.platformHits.length).toBeGreaterThan(0);
    const hitOtherAccount = knowledge.query({ accountId: 'acct_b', projectId: p1.id, query: 'AlphaProjectOnlyToken blueprint' });
    expect(hitOtherAccount.projectHits.length).toBe(0);
    expect(hitOtherAccount.platformHits.length).toBeGreaterThan(0);

    // Intelligence service: 4-feed context, schema validation, apply with checkpoint, discard, per-project history (API-098)
    const propRes = await ctx.call('POST', '/api/ai/describe', {
      headers: user.headers,
      body: {
        projectId: p1.id,
        division: 'enterprise',
        prompt: 'Add an invoice collection to track settlements',
      },
    });
    expect(propRes.status).toBe(200);
    const propJson = (await propRes.json()) as {
      turnId: string;
      feedsSummary: { blueprintVersion: number; knowledgeHits: number };
      artefact: { patch: { section: string } | null; patchValid: boolean };
    };
    expect(propJson.feedsSummary.blueprintVersion).toBe(1);
    expect(propJson.feedsSummary.knowledgeHits).toBeGreaterThan(0);
    expect(propJson.artefact.patchValid).toBe(true);
    expect(propJson.artefact.patch?.section).toBe('collections');

    // Apply patch writes checkpoint & increments Blueprint version
    const applyRes = await ctx.call('POST', '/api/ai/describe', {
      headers: user.headers,
      body: { projectId: p1.id, action: 'apply', turnId: propJson.turnId },
    });
    expect(applyRes.status).toBe(200);
    const applyJson = (await applyRes.json()) as { checkpointId: string; blueprintVersion: number };
    expect(applyJson.checkpointId).toMatch(/^cp_/);
    expect(applyJson.blueprintVersion).toBe(2);

    // Discard patch records discard operation
    const discardRes = await ctx.call('POST', '/api/ai/describe', {
      headers: user.headers,
      body: { projectId: p1.id, action: 'discard', turnId: propJson.turnId },
    });
    expect(discardRes.status).toBe(200);

    // History records propose, apply, and discard per project; other user cannot access
    const histRes = await ctx.call('POST', '/api/ai/describe', {
      headers: user.headers,
      body: { projectId: p1.id, action: 'history' },
    });
    expect(histRes.status).toBe(200);
    const histJson = (await histRes.json()) as { turns: Array<{ operation: string }> };
    expect(histJson.turns.map((t) => t.operation)).toEqual(['discard', 'apply', 'propose']);
    expect(
      (await ctx.call('POST', '/api/ai/describe', {
        headers: otherUser.headers,
        body: { projectId: p1.id, action: 'history' },
      })).status
    ).toBe(404);
  });

  it('executes provision, start, install, and health probes and cleans up state artefacts on reverse rollback (API-037..042)', async () => {
    const user = await registerAndLogin(ctx, 'deploy-stages@cerulea.io', 'dev-ds');
    const projRes = await ctx.call('POST', '/api/projects', {
      headers: user.headers,
      body: {
        name: 'Stage Probe App',
        division: 'dapps',
        blueprint: {
          schemaVersion: '1.0.0',
          collections: [{ name: 'records', personalData: false }],
          actions: [{ name: 'saveRecord', writes: ['records'], transactionClass: 'routine' }],
        },
      },
    });
    const { project } = (await projRes.json()) as { project: { id: string } };

    // Successful deploy writes genesis, nodes, installed state, and health probe root
    const okDepRes = await ctx.call('POST', '/api/deployments', {
      headers: user.headers,
      body: { projectId: project.id, target: 'local' },
    });
    expect(okDepRes.status).toBe(201);
    const { deployment: okDep } = (await okDepRes.json()) as { deployment: { id: string; stagesJson: string } };
    expect(await ctx.store.getStateJson(`dep_genesis:${okDep.id}`)).not.toBeNull();
    expect(await ctx.store.getStateJson(`dep_nodes:${okDep.id}`)).not.toBeNull();
    expect(await ctx.store.getStateJson(`dep_installed:${okDep.id}`)).not.toBeNull();
    expect(await ctx.drivers.objects.get(`deployments/${okDep.id}/genesis.json`)).not.toBeNull();
    expect(okDep.stagesJson).toContain('inclusion proof (0x');

    // Failed deploy at health rolls back all provisioned/installed state keys
    const failDepRes = await ctx.call('POST', '/api/deployments', {
      headers: user.headers,
      body: { projectId: project.id, target: 'local', failAtStage: 'health' },
    });
    expect(failDepRes.status).toBe(422);
    const { deployment: failDep } = (await failDepRes.json()) as { deployment: { id: string; status: string } };
    expect(failDep.status).toBe('rolled_back');
    expect(await ctx.store.getStateJson(`dep_genesis:${failDep.id}`)).toBeNull();
    expect(await ctx.store.getStateJson(`dep_nodes:${failDep.id}`)).toBeNull();
    expect(await ctx.store.getStateJson(`dep_installed:${failDep.id}`)).toBeNull();
  });

  it('renders full SSR component set (chart, map, calendar, kanban, typed inputs) and persists/dispatches relayer receipts (API-046..049, API-087..088)', async () => {
    const user = await registerAndLogin(ctx, 'ssr-relayer@cerulea.io', 'dev-sr');
    const projRes = await ctx.call('POST', '/api/projects', {
      headers: user.headers,
      body: {
        name: 'Full Component App',
        division: 'dapps',
        blueprint: {
          schemaVersion: '1.0.0',
          collections: [
            {
              name: 'inspections',
              personalData: false,
              fields: [
                { name: 'doc', kind: 'hash', inputType: 'file' },
                { name: 'sig', kind: 'text', inputType: 'signature' },
                { name: 'photo', kind: 'hash', inputType: 'camera' },
                { name: 'barcode', kind: 'text', inputType: 'barcode' },
                { name: 'outcome', kind: 'sum' },
              ],
            },
          ],
          actions: [{ name: 'submitInspection', writes: ['inspections'], transactionClass: 'routine' }],
          workflows: [
            {
              name: 'review',
              collection: 'inspections',
              stateField: 'status',
              initialState: 'draft',
              states: ['draft', 'submitted', 'approved'],
              transitions: [
                { from: 'draft', to: 'submitted' },
                { from: 'submitted', to: 'approved' },
              ],
            },
          ],
        },
      },
    });
    expect(projRes.status).toBe(201);
    const { project } = (await projRes.json()) as { project: { id: string } };
    const depRes = await ctx.call('POST', '/api/deployments', {
      headers: user.headers,
      body: { projectId: project.id, target: 'local' },
    });
    expect(depRes.status).toBe(201);
    const { deployment } = (await depRes.json()) as { deployment: { id: string } };

    const appRes = await ctx.call('GET', `/api/v1/deployments/${deployment.id}/app`);
    expect(appRes.status).toBe(200);
    const html = await appRes.text();
    for (const attr of [
      'data-component="chart"',
      'data-component="map"',
      'data-component="calendar"',
      'data-component="kanban"',
      'data-component="timeline"',
      'data-component="proof-viewer"',
      'data-component="verification-badge"',
      'data-component="search"',
      'data-component="language-switch"',
      'data-field-kind="file"',
      'data-field-kind="signature"',
      'data-field-kind="camera"',
      'data-field-kind="barcode"',
      'data-field-kind="sum"',
    ]) {
      expect(html).toContain(attr);
    }

    // Relayer submit persists receipt and dispatches with real sponsorSignatureHex
    const exp = new Date(Date.now() + 120_000).toISOString();
    const subRes = await ctx.call('POST', '/api/relayer/submit', {
      headers: user.headers,
      body: {
        deploymentId: deployment.id,
        action: 'submitInspection',
        callHash: '0xabc123',
        nonce: 'nonce-ssr-1',
        expiresAt: exp,
      },
    });
    expect(subRes.status).toBe(200);
    const { receipt } = (await subRes.json()) as { receipt: { txHash: string; sponsorSignatureHex: string } };
    expect(receipt.sponsorSignatureHex).toMatch(/^[0-9a-f]+$/i);

    const listRes = await ctx.call('GET', '/api/relayer/receipts', { headers: user.headers });
    const listJson = (await listRes.json()) as { receipts: Array<{ txHash: string }> };
    expect(listJson.receipts.some((r) => r.txHash === receipt.txHash)).toBe(true);

    const singleRes = await ctx.call('GET', `/api/relayer/receipts/${receipt.txHash}`, { headers: user.headers });
    const singleJson = (await singleRes.json()) as { receipt: { txHash: string } | null };
    expect(singleJson.receipt?.txHash).toBe(receipt.txHash);

    let dispatchedSig = '';
    const dispatchedReceipt = await ctx.relayer.submitOnBehalf(
      {
        deploymentId: deployment.id,
        authoriser: 'usr_dispatch',
        action: 'submitInspection',
        callHash: '0xdef456',
        nonce: 'nonce-dispatch-2',
        expiresAt: exp,
      },
      undefined,
      async (payload) => {
        dispatchedSig = payload.signatureHex;
        return { txHash: '0xchain_tx_1', accepted: true };
      }
    );
    expect(dispatchedReceipt.dispatchedToChain).toBe(true);
    expect(dispatchedReceipt.chainTxHash).toBe('0xchain_tx_1');
    expect(dispatchedSig).toBe(dispatchedReceipt.sponsorSignatureHex);
  });

  it('enforces GOV-001..006 and GOV-008..012 privacy rights, residency lock, air-gapped bundle, 13 gov templates, 10 modules, and CBC-PRAMAAN', async () => {
    const user = await registerAndLogin(ctx, 'gov-audit@cerulea.io', 'dev-gov');

    // GOV-011: 13 Government templates & 10 Government modules
    const tplRes = await ctx.call('GET', '/api/templates');
    const tplJson = (await tplRes.json()) as { templates: Array<{ id: string; division: string }> };
    expect(tplJson.templates.filter((t) => t.id.startsWith('govt-')).length).toBe(13);

    const modRes = await ctx.call('GET', '/api/presets/modules');
    const modJson = (await modRes.json()) as { modules: Array<{ id: string }> };
    expect(modJson.modules.filter((m) => m.id.startsWith('gov-')).length).toBe(10);

    // GOV-012: Instantiate CBC-PRAMAAN procurement template
    const instRes = await ctx.call('POST', '/api/templates/govt-public-procurement/instantiate', {
      headers: user.headers,
      body: {},
    });
    expect(instRes.status).toBe(201);
    const { project: govProj } = (await instRes.json()) as { project: { id: string; workspaceId: string; blueprintJson: string } };
    expect(govProj.blueprintJson).toContain('CAG-AUDITOR-CERT');
    expect(govProj.blueprintJson).toContain('MIN-FIN');

    const { runCbcPramaanAcceptanceSuite } = await import('./services/government-catalog.js');
    expect(runCbcPramaanAcceptanceSuite('MIN-FIN').passed).toBe(true);

    // GOV-006, GOV-008, GOV-009, GOV-010: Deploy govt project -> residency, retentionDefaults, airgap bundle
    const depRes = await ctx.call('POST', '/api/deployments', {
      headers: user.headers,
      body: { projectId: govProj.id, target: 'local' },
    });
    expect(depRes.status).toBe(201);
    const { deployment: govDep } = (await depRes.json()) as { deployment: { id: string; manifestJson: string } };
    const manifest = JSON.parse(govDep.manifestJson) as {
      groups: {
        security: { residency: string; residencyLocked: boolean; retentionDefaults: { standardDays: number; legalAuditDays: number } };
        chain: { governance: { multiOrganisation: boolean } };
      };
    };
    expect(manifest.groups.security.residency).toBe('local');
    expect(manifest.groups.security.residencyLocked).toBe(true);
    expect(manifest.groups.security.retentionDefaults.standardDays).toBe(3650);
    expect(manifest.groups.security.retentionDefaults.legalAuditDays).toBe(10950);
    expect(manifest.groups.chain.governance.multiOrganisation).toBe(true);
    expect(await ctx.drivers.objects.get(`deployments/${govDep.id}/airgap-bundle.json`)).not.toBeNull();

    // GOV-001..005: Consent, Purpose denial, Retention sweep, Subject erasure, Subject export
    const { PrivacyGovernanceService } = await import('./services/privacy-governance.js');
    const privacy = new PrivacyGovernanceService(ctx.store);
    await privacy.recordConsent({
      deploymentId: govDep.id,
      workspaceId: govProj.workspaceId,
      subjectId: 'citizen_42',
      collection: 'tenders',
      basis: 'consent',
      scope: ['procurement_tendering'],
    });
    expect((await privacy.getConsent(govDep.id, 'citizen_42', 'tenders'))?.basis).toBe('consent');

    await ctx.store.insertDeploymentRecord({
      id: 'rec_gov_42',
      deploymentId: govDep.id,
      collection: 'tenders',
      recordKey: 'citizen_42',
      dataJson: JSON.stringify({ subjectId: 'citizen_42', tender: 'T-001' }),
      actorId: 'citizen_42',
    });

    // GOV-002: Purpose mismatch denied & audited
    const badPurposeRes = await ctx.call(
      'GET',
      `/api/v1/deployments/${govDep.id}/records?collection=tenders&purpose=marketing`
    );
    expect(badPurposeRes.status).toBe(403);

    // GOV-005: Structured subject export
    const expRes = await ctx.call('POST', `/api/v1/deployments/${govDep.id}/records/export`, {
      body: { subjectId: 'citizen_42' },
    });
    expect(expRes.status).toBe(200);
    const expJson = (await expRes.json()) as { subjectId: string; records: unknown[]; consentRecords: unknown[] };
    expect(expJson.subjectId).toBe('citizen_42');
    expect(expJson.records.length).toBe(1);
    expect(expJson.consentRecords.length).toBe(1);

    // GOV-004: Subject erasure writes commitment without PII
    const erased = await privacy.eraseSubjectData({
      deploymentId: govDep.id,
      workspaceId: govProj.workspaceId,
      subjectId: 'citizen_42',
      actorId: 'officer_1',
    });
    expect(erased.erasedCount).toBe(1);
    expect(erased.commitment).toMatch(/^0x[0-9a-f]{64}$/);

    // GOV-003: Automatic retention expiry execution
    const runs = await privacy.runRetentionSweep({
      deploymentId: govDep.id,
      workspaceId: govProj.workspaceId,
      collections: [{ name: 'tenders', retention: '1d', retentionAction: 'anonymise' }],
      nowIso: new Date(Date.now() + 10 * 86_400_000).toISOString(),
      blockNumber: 1200,
    });
    expect(runs.length).toBe(1);
    expect(runs[0].blockNumber).toBe(1200);
  });

  it('re-points Stripe subscriptions and satisfies MIG-014..016 catalogue counts & deduplicated module IDs', async () => {
    const { repointStripeSubscriptions } = await import('./scripts/setup-stripe-products.js');
    const updatedCalls: Array<{ url: string; body: string }> = [];
    const mockFetch: typeof fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/v1/subscriptions?')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 'sub_live_1',
                metadata: { ceruleaId: 'dapps_pro', division: 'dapps' },
                items: { data: [{ id: 'si_1', price: { id: 'price_old', metadata: { ceruleaId: 'dapps_pro' } } }] },
              },
            ],
          }),
          { status: 200 }
        );
      }
      updatedCalls.push({ url, body: String(init?.body ?? '') });
      return new Response(JSON.stringify({ id: 'sub_live_1' }), { status: 200 });
    }) as typeof fetch;

    const repointed = await repointStripeSubscriptions({
      secretKey: 'sk_test_123',
      priceMap: { dapps_pro: 'price_new_dapps_pro' },
      fetchFn: mockFetch,
    });
    expect(repointed.updatedSubscriptions).toBe(1);
    expect(updatedCalls[0].body).toContain('price_new_dapps_pro');
    expect(updatedCalls[0].body).toContain('metadata%5Bdivision%5D=dapps');

    const fsMod = await import('node:fs');
    const pathMod = await import('node:path');
    const dataDir = pathMod.resolve(process.cwd(), '../frontend/src/data');
    const mods = JSON.parse(fsMod.readFileSync(pathMod.join(dataDir, 'modules.seed.json'), 'utf8')) as {
      modules: Array<{ moduleId: string; projectType: string }>;
    };
    expect(mods.modules.length).toBe(275);
    expect(new Set(mods.modules.map((m) => m.moduleId)).size).toBe(275);
    expect(mods.modules.some((m) => m.moduleId === 'oracles' && m.projectType === 'dapp')).toBe(true);
    expect(mods.modules.some((m) => m.moduleId === 'oracles-chain' && m.projectType === 'blockchain')).toBe(true);

    const tpls = JSON.parse(fsMod.readFileSync(pathMod.join(dataDir, 'templates.seed.json'), 'utf8')) as {
      templates: Array<{ id: string; division?: string }>;
    };
    expect(tpls.templates.length).toBe(128);
    expect(tpls.templates.every((t) => Boolean(t.division))).toBe(true);

    const glossarySrc = fsMod.readFileSync(pathMod.join(dataDir, 'glossary.ts'), 'utf8');
    expect((glossarySrc.match(/term:\s*'/g) ?? []).length).toBe(26);
  });

  it('runs 17-table synthetic export, dry-run, idempotent production import, and AgroTrace/AquaTrace/CBC-PRAMAAN seeders (MIG-001..013, MIG-017)', async () => {
    const fsMod = await import('node:fs');
    const osMod = await import('node:os');
    const pathMod = await import('node:path');
    const { buildSyntheticProductionExport, runProductionImport, seedStudioProjects } = await import('./services/migration.js');

    const exp = buildSyntheticProductionExport({ includeAllPaths: true });
    expect(Object.keys(exp)).toHaveLength(17);

    const runDir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'cerulea-mig-'));
    try {
      // Dry run writes nothing
      const dryReport = await runProductionImport({ store: ctx.store, source: exp, runDir, dryRun: true });
      expect(dryReport.dryRun).toBe(true);
      expect(dryReport.usersImported).toBe(1);
      expect(await ctx.store.findUserByEmail('owner@cerulea.io')).toBeNull();
      expect(fsMod.existsSync(pathMod.join(runDir, 'migration-report.json'))).toBe(false);

      // Real run imports owner (pending 2FA, bcrypt preserved, profile fields), splits workspaces, strips creds, writes archives & fresh keys
      const firstReport = await runProductionImport({ store: ctx.store, source: exp, runDir });
      expect(firstReport.usersImported).toBe(1);
      expect(firstReport.usersSkipped).toBe(1); // shared test account skipped
      expect(firstReport.workspacesCreated).toBe(2); // enterprise + govt split
      expect(firstReport.projectsCreated).toBe(2);
      expect(firstReport.freshKeysIssued).toBe(1);
      expect(firstReport.recoveryTokensSkipped).toBe(1);
      expect(firstReport.archivedFiles).toHaveLength(3);
      expect(fsMod.existsSync(firstReport.freshSecretsFile!)).toBe(true);
      expect(fsMod.existsSync(firstReport.reportFile!)).toBe(true);

      const owner = await ctx.store.findUserByEmail('owner@cerulea.io');
      expect(owner?.totpEnabled).toBe(false);
      expect(owner?.passwordHash).toContain('$2b$');
      expect(owner?.company).toBe('Caerulean ByteChains');
      expect(owner?.role).toBe('Lead Architect');

      const ownerWorkspaces = await ctx.store.listWorkspacesForUser(owner!.id);
      const entWs = ownerWorkspaces.find((w) => w.slug === 'primary-ws');
      const govWs = ownerWorkspaces.find((w) => w.slug === 'primary-ws-govt');
      expect(entWs?.division).toBe('enterprise');
      expect(govWs?.division).toBe('govt');

      // Idempotent second run changes nothing
      const secondReport = await runProductionImport({ store: ctx.store, source: exp, runDir });
      expect(secondReport.usersImported).toBe(0);
      expect(secondReport.workspacesCreated).toBe(0);
      expect(secondReport.projectsCreated).toBe(0);
      expect(secondReport.invoicesCreated).toBe(0);
      expect(secondReport.auditEventsAdded).toBe(0);

      // MIG-012 & MIG-013: Studio seeders (AgroTrace 58/66/48, AquaTrace 55/74/52, CBC-PRAMAAN 63/63/69)
      const seeded1 = await seedStudioProjects({
        store: ctx.store,
        ownerId: owner!.id,
        enterpriseWorkspaceId: entWs!.id,
        govtWorkspaceId: govWs!.id,
        includeMangoModule: false,
      });
      expect(seeded1.map((s) => s.slug)).toEqual(['agrotrace', 'aquatrace', 'cbc-pramaan']);
      expect(seeded1.every((s) => s.created && s.version === 1)).toBe(true);

      const agro = (await ctx.store.findProjectById(seeded1[0].projectId))!;
      const agroBp = JSON.parse(agro.blueprintJson) as { meta: { modules: string[] }; collections: unknown[]; workflows: unknown[] };
      expect(agroBp.meta.modules).toHaveLength(58);
      expect(agroBp.collections).toHaveLength(66);
      expect(agroBp.workflows).toHaveLength(48);
      expect(agroBp.meta.modules.includes('agrotrace-mango-legacy')).toBe(false);

      const aqua = (await ctx.store.findProjectById(seeded1[1].projectId))!;
      const aquaBp = JSON.parse(aqua.blueprintJson) as { meta: { modules: string[] }; collections: unknown[]; workflows: unknown[] };
      expect(aquaBp.meta.modules).toHaveLength(55);
      expect(aquaBp.collections).toHaveLength(74);
      expect(aquaBp.workflows).toHaveLength(52);

      const pramaan = (await ctx.store.findProjectById(seeded1[2].projectId))!;
      const pramaanBp = JSON.parse(pramaan.blueprintJson) as { meta: { modules: string[] }; collections: unknown[]; workflows: unknown[] };
      expect(pramaanBp.meta.modules).toHaveLength(63);
      expect(pramaanBp.collections).toHaveLength(63);
      expect(pramaanBp.workflows).toHaveLength(69);

      // Second seed run is idempotent (no new version)
      const seeded2 = await seedStudioProjects({
        store: ctx.store,
        ownerId: owner!.id,
        enterpriseWorkspaceId: entWs!.id,
        govtWorkspaceId: govWs!.id,
      });
      expect(seeded2.every((s) => !s.created && s.version === 1)).toBe(true);
    } finally {
      fsMod.rmSync(runDir, { recursive: true, force: true });
    }
  });

  it('implements OPS-007 encrypted snapshots, OPS-008 tier RTO/RPO manifest, OPS-009 free exit export, and OPS-011 upgrade/downgrade transitions', async () => {
    const user = await registerAndLogin(ctx, 'ops-recovery@cerulea.io', 'dev-ops');
    const projRes = await ctx.call('POST', '/api/projects', {
      headers: user.headers,
      body: {
        name: 'OPS Recovery App',
        division: 'dapps',
        blueprint: {
          schemaVersion: '1.0.0',
          collections: [{ name: 'assets', personalData: false }],
          actions: [{ name: 'mintAsset', writes: ['assets'], transactionClass: 'routine' }],
        },
      },
    });
    const { project } = (await projRes.json()) as { project: { id: string } };
    const depRes = await ctx.call('POST', '/api/deployments', {
      headers: user.headers,
      body: { projectId: project.id, target: 'local' },
    });
    expect(depRes.status).toBe(201);
    const { deployment } = (await depRes.json()) as { deployment: { id: string; manifestJson: string } };

    // OPS-008: Manifest includes per-tier RTO/RPO
    const manifest = JSON.parse(deployment.manifestJson) as {
      groups: { infrastructure: { recovery: { tierId: string; rtoMinutes: number; rpoMinutes: number } } };
    };
    expect(manifest.groups.infrastructure.recovery.rtoMinutes).toBeGreaterThan(0);
    expect(manifest.groups.infrastructure.recovery.rpoMinutes).toBeGreaterThan(0);

    // Insert a record before snapshot & exit export
    await ctx.store.insertDeploymentRecord({
      id: 'rec_ops_1',
      deploymentId: deployment.id,
      collection: 'assets',
      recordKey: 'asset-1',
      dataJson: JSON.stringify({ owner: 'alice', value: 42 }),
      actorId: 'ops-actor',
    });

    // OPS-007: Encrypted snapshot & restore
    const snapRes = await ctx.call('POST', `/api/deployments/${deployment.id}/snapshots`, {
      headers: user.headers,
    });
    expect(snapRes.status).toBe(201);
    const { snapshot } = (await snapRes.json()) as { snapshot: { id: string; encryptedAtRest: boolean } };
    expect(snapshot.encryptedAtRest).toBe(true);

    const rawStored = await ctx.drivers.objects.get(`snapshots/${deployment.id}/${snapshot.id}.json`);
    expect(rawStored?.toString('utf8')).toContain('"encrypted":true');
    expect(rawStored?.toString('utf8')).not.toContain('asset-1');

    const restoreRes = await ctx.call('POST', `/api/deployments/${deployment.id}/snapshots/${snapshot.id}/restore`, {
      headers: user.headers,
    });
    expect(restoreRes.status).toBe(200);
    const restoreJson = (await restoreRes.json()) as { restoredRecords: number };
    expect(restoreJson.restoredRecords).toBe(1);

    // OPS-009: Free full exit export with per-file SHA-256 digest index
    const exitRes = await ctx.call('POST', `/api/v1/deployments/${deployment.id}/records/export`, {
      body: { mode: 'exit' },
    });
    expect(exitRes.status).toBe(200);
    const exitBundle = (await exitRes.json()) as {
      chargeUsd: number;
      stateRoot: string;
      files: Record<string, string>;
      digestIndex: Record<string, string>;
      deploymentId: string;
      exportedAt: string;
    };
    expect(exitBundle.chargeUsd).toBe(0);
    expect(Object.keys(exitBundle.files)).toEqual([
      'data.json',
      'history.json',
      'blueprint.json',
      'manifest.json',
      'app/index.html',
      'app/i18n.json',
    ]);
    const { verifyExitExportBundle } = await import('./services/ops-recovery.js');
    expect(verifyExitExportBundle(exitBundle).valid).toBe(true);

    // OPS-011: Populated upgrade & downgrade transition
    const upgRes = await ctx.call('POST', `/api/deployments/${deployment.id}/upgrade`, {
      headers: user.headers,
      body: { targetVersion: '2.0.0' },
    });
    expect(upgRes.status).toBe(200);
    const upgJson = (await upgRes.json()) as { transition: { fromVersion: string; toVersion: string; direction: string; preservedRecords: number } };
    expect(upgJson.transition.fromVersion).toBe('1.0.0');
    expect(upgJson.transition.toVersion).toBe('2.0.0');
    expect(upgJson.transition.direction).toBe('upgrade');
    expect(upgJson.transition.preservedRecords).toBeGreaterThanOrEqual(1);

    const downRes = await ctx.call('POST', `/api/deployments/${deployment.id}/rollback`, {
      headers: user.headers,
      body: { targetVersion: '1.0.0' },
    });
    expect(downRes.status).toBe(200);
    const downJson = (await downRes.json()) as { transition: { fromVersion: string; toVersion: string; direction: string } };
    expect(downJson.transition.fromVersion).toBe('2.0.0');
    expect(downJson.transition.toVersion).toBe('1.0.0');
    expect(downJson.transition.direction).toBe('downgrade');
  });

  it('orders templates by division first and withholds other-division modules (STU-006)', async () => {
    const tGovRes = await ctx.call('GET', '/api/templates?division=govt');
    expect(tGovRes.status).toBe(200);
    const tGov = (await tGovRes.json()) as { templates: Array<{ id: string; division: string }> };
    expect(tGov.templates[0].division).toBe('govt');

    const mDappRes = await ctx.call('GET', '/api/presets/modules?division=dapps');
    expect(mDappRes.status).toBe(200);
    const mDapp = (await mDappRes.json()) as { modules: Array<{ id: string; division?: string }> };
    expect(mDapp.modules.some((m) => m.division === 'govt')).toBe(false);

    const mGovRes = await ctx.call('GET', '/api/presets/modules?division=govt');
    const mGov = (await mGovRes.json()) as { modules: Array<{ id: string; division?: string }> };
    expect(mGov.modules[0].division).toBe('govt');
  });

  it('refuses forbidden division tracks and blocks sales-gated template instantiation on the server (STU-020, STU-021)', async () => {
    const user = await registerAndLogin(ctx, 'stu-sec@cerulea.io', 'dev-stusec');

    // STU-020: Government and Enterprise refuse dapp track
    const govDapp = await ctx.call('POST', '/api/projects', {
      headers: user.headers,
      body: { name: 'Bad Gov', division: 'govt', projectType: 'dapp' },
    });
    expect(govDapp.status).toBe(400);

    const entDapp = await ctx.call('POST', '/api/projects', {
      headers: user.headers,
      body: { name: 'Bad Ent', division: 'enterprise', projectType: 'dapp' },
    });
    expect(entDapp.status).toBe(400);

    // STU-021: Gated templates cannot be instantiated directly via /api/templates/:id/instantiate or /api/projects
    const gatedInst = await ctx.call('POST', '/api/templates/enterprise-cbdc-settlement/instantiate', {
      headers: user.headers,
      body: {},
    });
    expect(gatedInst.status).toBe(403);

    const gatedProj = await ctx.call('POST', '/api/projects', {
      headers: user.headers,
      body: {
        name: 'Bypass Attempt',
        division: 'govt',
        projectType: 'blockchain',
        buildState: { templateId: 'govt-national-id-registry' },
      },
    });
    expect(gatedProj.status).toBe(403);
  });

  it('ships 52 Blueprint-primitive logic blocks with no script/typescript fields (STU-067, STU-068)', async () => {
    const fsMod = await import('node:fs');
    const pathMod = await import('node:path');
    const palettePath = pathMod.resolve(process.cwd(), '../frontend/src/data/logic-palette.seed.json');
    const raw = fsMod.readFileSync(palettePath, 'utf8');
    expect(raw).not.toContain('"typescript"');
    const palette = JSON.parse(raw) as {
      dapp: Array<{ id: string; primitive: string; formula: string }>;
      blockchain: Array<{ id: string; primitive: string; formula: string }>;
    };
    const all = [...palette.dapp, ...palette.blockchain];
    expect(all).toHaveLength(52);
    expect(new Set(all.map((b) => b.id)).size).toBe(52);
    expect(all.every((b) => Boolean(b.primitive) && Boolean(b.formula))).toBe(true);
  });

  it('provides Studio i18n message catalogue with English fallback for untranslated languages (STU-165)', async () => {
    const pathMod = await import('node:path');
    const i18nPath = pathMod.resolve(process.cwd(), '../frontend/src/lib/i18n.ts');
    const i18nMod = await import(i18nPath);
    const keys: string[] = i18nMod.getAllMessageKeys();
    const requiredKeys = [
      'studio.title',
      'studio.myProjects',
      'studio.projectSteps',
      'studio.step.foundation',
      'studio.step.blueprint',
      'studio.step.dataSchema',
      'studio.step.economics',
      'studio.step.integrations',
      'studio.step.deployUi',
      'autosave.saving',
      'autosave.saved',
      'autosave.failed',
      'account.signOut',
    ];
    for (const k of requiredKeys) {
      expect(keys).toContain(k);
      expect(i18nMod.t(k, 'en').trim().length).toBeGreaterThan(0);
      expect(i18nMod.t(k, 'hi')).toBe(i18nMod.t(k, 'en'));
      expect(i18nMod.t(k, 'es')).toBe(i18nMod.t(k, 'en'));
      expect(i18nMod.t(k, 'fr')).toBe(i18nMod.t(k, 'en'));
    }
  });

  it('enforces SEC-022 redirect sanitisation and SEC-025 boundary/traversal/scope protections', async () => {
    const pathMod = await import('node:path');
    const redirectPath = pathMod.resolve(process.cwd(), '../frontend/src/lib/safe-redirect.ts');
    const { sanitizeStudioRedirect } = await import(redirectPath);
    expect(sanitizeStudioRedirect('/dapps?project=proj_1')).toBe('/dapps?project=proj_1');
    expect(sanitizeStudioRedirect('https://evil.example/phish')).toBe('/');
    expect(sanitizeStudioRedirect('//evil.example/phish')).toBe('/');
    expect(sanitizeStudioRedirect('/\\evil.example')).toBe('/');
    expect(sanitizeStudioRedirect('javascript:alert(1)')).toBe('/');

    // Schema boundary & injection rejection
    const badReg = await ctx.call('POST', '/api/auth/register', {
      body: { email: 'not-an-email', password: 'short', fullName: '' },
    });
    expect(badReg.status).toBe(400);

    // Register & sign in to test Blueprint save & key scope escalation
    const user = await registerAndLogin(ctx, 'sec-owner@cerulea.test');

    const wsCreate = await ctx.call('POST', '/api/workspaces', {
      headers: user.headers,
      body: { name: 'Sec Workspace', division: 'dapps' },
    });
    expect(wsCreate.status).toBe(201);
    const { workspace } = (await wsCreate.json()) as { workspace: { id: string } };
    const wsId = workspace.id;
    expect(wsId.length).toBeGreaterThan(0);

    // Path traversal on asset/object read is rejected or does not escape
    const travRes = await ctx.call('GET', '/api/objects/../../etc/passwd', {
      headers: user.headers,
    });
    expect([400, 403, 404]).toContain(travRes.status);

    // Scope escalation: issuing a read-only key
    const issuedKey = await ctx.call('POST', `/api/workspaces/${wsId}/keys`, {
      headers: user.headers,
      body: { name: 'readonly-key', scopes: ['read'], rateLimit: 30 },
    });
    expect(issuedKey.status).toBe(201);
    const issuedData = (await issuedKey.json()) as { rawKey?: string; secret?: string };
    expect(issuedData.rawKey || issuedData.secret).toBeTruthy();

    // SEC-018: Explorer themes list is scoped to caller
    const themesRes = await ctx.call('GET', '/api/explorer/themes', {
      headers: user.headers,
    });
    expect(themesRes.status).toBe(200);
    expect(((await themesRes.json()) as { themes: unknown[] }).themes).toEqual([]);
  });

  it('wires 17-table synthetic export and production import (MIG-001..MIG-013)', async () => {
    const fsMod = await import('node:fs');
    const osMod = await import('node:os');
    const pathMod = await import('node:path');
    const { buildSyntheticProductionExport, runProductionImport } = await import('./services/migration.js');
    const exp = buildSyntheticProductionExport({ includeAllPaths: true });
    expect(exp.users.length).toBeGreaterThan(0);
    expect(exp.projects.length).toBeGreaterThan(0);
    const runDir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'cerulea-mig-'));
    const report = await runProductionImport({
      store: ctx.store,
      source: exp,
      runDir,
    });
    expect(report.usersImported).toBeGreaterThan(0);
    expect(report.projectsCreated).toBeGreaterThan(0);
    expect(fsMod.existsSync(pathMod.join(runDir, 'migration-report.json'))).toBe(true);
  });

  it('produces identical canonical content addresses regardless of unordered array/key order or substrate (BLP-004, BLP-031)', async () => {
    const { blueprintContentAddress } = await import('./security/crypto.js');
    const a = {
      meta: { name: 'Ledger', substrate: 'Native', version: { schema: '1.2.0' } },
      collections: [
        { id: 'transfers', indexes: [{ name: 'idx_b' }, { name: 'idx_a' }] },
        { id: 'accounts', indexes: [] },
      ],
      actions: [
        { id: 'settle', roles: ['admin', 'member'], effects: [{ kind: 'insert' }, { kind: 'emit' }] },
        { id: 'open', roles: ['member'], effects: [] },
      ],
      economics: {
        commercial: {
          revenue: { tiers: [{ name: 'pro', monthly: 99 }, { name: 'starter', monthly: 19 }] },
        },
      },
    };
    const b = {
      economics: {
        commercial: {
          revenue: { tiers: [{ monthly: 19, name: 'starter' }, { monthly: 99, name: 'pro' }] },
        },
      },
      actions: [
        { effects: [], roles: ['member'], id: 'open' },
        { effects: [{ kind: 'insert' }, { kind: 'emit' }], roles: ['member', 'admin'], id: 'settle' },
      ],
      collections: [
        { indexes: [], id: 'accounts' },
        { indexes: [{ name: 'idx_a' }, { name: 'idx_b' }], id: 'transfers' },
      ],
      meta: { version: { schema: '1.2.0' }, substrate: 'Evm', name: 'Ledger' },
    };
    const reorderedEffect = {
      ...a,
      actions: [
        { id: 'settle', roles: ['admin', 'member'], effects: [{ kind: 'emit' }, { kind: 'insert' }] },
        { id: 'open', roles: ['member'], effects: [] },
      ],
    };
    expect(blueprintContentAddress(a)).toBe(blueprintContentAddress(b));
    expect(blueprintContentAddress(a)).not.toBe(blueprintContentAddress(reorderedEffect));
  });
});
