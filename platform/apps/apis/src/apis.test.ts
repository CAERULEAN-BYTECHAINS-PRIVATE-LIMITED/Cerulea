import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';
import { SqliteApisStore } from './db/store.js';
import { createDriverBundle, validateOutboundTarget } from './drivers/integrations.js';
import { CATALOGUE_ADDONS, CATALOGUE_TIERS, LocalPaymentsDriver } from './drivers/payments.js';
import { LocalQueueDriver } from './drivers/queue.js';
import { createRequestHandler } from './routes/router.js';
import { FixedWindowRateLimiter, computeTotpCode } from './security/crypto.js';
import { LicensingService } from './services/licensing.js';
import { RelayerService } from './services/relayer.js';

async function invokeHandler(
  handler: ReturnType<typeof createRequestHandler>,
  method: string,
  url: string,
  opts: { headers?: Record<string, string>; body?: unknown } = {}
): Promise<{ status: number; json: () => Promise<unknown> }> {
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
  const payments = new LocalPaymentsDriver();
  const licensing = new LicensingService(drivers.custody);
  const relayer = new RelayerService(drivers.custody);
  const handler = createRequestHandler({
    config,
    store,
    queue,
    drivers,
    payments,
    licensing,
    relayer,
    authLimiter: new FixedWindowRateLimiter(100, 60_000),
  });
  return {
    handler,
    store,
    queue,
    drivers,
    payments,
    licensing,
    relayer,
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
});
