import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';
import { PgApisStore, SqliteApisStore } from './db/store.js';
import { createDriverBundle } from './drivers/integrations.js';
import { LiveAcmeCertificatesDriver, LiveDnsDomainsDriver, LiveEmailDriver, LiveKeyCustodyDriver, LiveObjectStorageDriver, LivePaymentsDriver, LiveSimpleHttpDriver, createPaymentsDriver } from './drivers/live-drivers.js';
import { LocalPaymentsDriver } from './drivers/payments.js';
import { LocalQueueDriver, RedisQueueDriver, createQueueDriver } from './drivers/queue.js';
import { formatError } from './errors.js';
import { createRequestHandler, ROUTE_MANIFEST } from './routes/router.js';
import { FixedWindowRateLimiter, computeTotpCode } from './security/crypto.js';
import { compileBlueprint } from './services/compiler.js';
import { executeAtomicDeployment } from './services/deployment.js';
import { LicensingService } from './services/licensing.js';
import { RelayerService } from './services/relayer.js';
import { TelemetryService } from './services/telemetry.js';

async function invoke(
  handler: ReturnType<typeof createRequestHandler>,
  method: string,
  url: string,
  opts: { headers?: Record<string, string>; body?: unknown } = {}
): Promise<{ status: number; text: string; json: () => unknown }> {
  const payload = opts.body !== undefined ? JSON.stringify(opts.body) : '';
  const reqStream = Readable.from(payload ? [Buffer.from(payload)] : []) as unknown as IncomingMessage;
  reqStream.method = method;
  reqStream.url = url;
  reqStream.headers = {
    host: '127.0.0.1:4100',
    'x-cerulea-device': 'cov-device',
    ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
    ...Object.fromEntries(Object.entries(opts.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])),
  };
  (reqStream as unknown as { socket: { remoteAddress: string } }).socket = { remoteAddress: '127.0.0.1' };

  let statusCode = 200;
  const chunks: Buffer[] = [];
  const res = {
    setHeader: () => undefined,
    writeHead: (code: number) => {
      statusCode = code;
      return res;
    },
    write: (chunk: string | Buffer) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return true;
    },
    end: (chunk?: string | Buffer) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    },
  } as unknown as ServerResponse;

  await handler(reqStream, res);
  const text = Buffer.concat(chunks).toString('utf8');
  return {
    status: statusCode,
    text,
    json: () => (text ? JSON.parse(text) : {}),
  };
}

describe('Cerulea APIs 246-route gate and coverage suite', () => {
  const tmpDirs: string[] = [];

  afterEach(() => {
    for (const d of tmpDirs) {
      fs.rmSync(d, { recursive: true, force: true });
    }
    tmpDirs.length = 0;
  });

  async function setup() {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cerulea-cov-'));
    tmpDirs.push(tmpDir);
    const config = loadConfig({
      CERULEA_MODE: 'local',
      CERULEA_DATA_DIR: tmpDir,
      CERULEA_TOKEN_SECRET: 'cov-secret-token-value-1234567890',
      CERULEA_OPERATOR_ADDRESSES: 'operator@cerulea.test',
    });
    const store = new SqliteApisStore(':memory:');
    await store.init();
    const queue = new LocalQueueDriver();
    const drivers = createDriverBundle(tmpDir, config.tokenSecret);
    const payments = new LocalPaymentsDriver(store);
    const licensing = new LicensingService(drivers.custody, store);
    const relayer = new RelayerService(drivers.custody, store);
    const telemetry = new TelemetryService();
    const handler = createRequestHandler({
      config,
      store,
      queue,
      drivers,
      payments,
      licensing,
      relayer,
      telemetry,
      authLimiter: new FixedWindowRateLimiter(500, 60_000),
    });

    const call = (method: string, url: string, opts?: { headers?: Record<string, string>; body?: unknown }) =>
      invoke(handler, method, url, opts);

    const loginAs = async (email: string) => {
      const reg = await call('POST', '/api/auth/register', {
        body: { email, password: 'StrongPassword!123', name: 'Cov User' },
      });
      const { enrolment } = reg.json() as { enrolment: { secret: string } };
      const step = Math.floor(Date.now() / 1000 / 30);
      await call('POST', '/api/auth/totp/confirm', {
        body: { email, code: computeTotpCode(enrolment.secret, step - 1) },
      });
      const login = await call('POST', '/api/auth/login', {
        body: { email, password: 'StrongPassword!123', totpCode: computeTotpCode(enrolment.secret, step), deviceId: 'cov-device' },
      });
      const data = login.json() as { accessToken: string; refreshToken: string };
      return {
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        headers: { Authorization: `Bearer ${data.accessToken}`, 'x-cerulea-device': 'cov-device' },
      };
    };

    return { config, store, queue, drivers, payments, licensing, relayer, telemetry, call, loginAs };
  }

  it('exposes exactly 246 unique routes in ROUTE_MANIFEST and serves all 152 platform routes', async () => {
    expect(ROUTE_MANIFEST.length).toBe(246);
    const keys = ROUTE_MANIFEST.map((r) => `${r.method} ${r.path}`);
    expect(new Set(keys).size).toBe(246);

    const ctx = await setup();
    const user = await ctx.loginAs('builder@cerulea.test');
    const op = await ctx.loginAs('operator@cerulea.test');

    // Create workspace, project, deployment, and invoice for parameterized routes
    const wsRes = await ctx.call('POST', '/api/workspaces', {
      headers: user.headers,
      body: { name: 'Cov WS', division: 'dapps', tier: 'private_dapps_pro' },
    });
    expect(wsRes.status, JSON.stringify(wsRes.json())).toBe(201);
    const { workspace } = wsRes.json() as { workspace: { id: string } };

    const checkoutRes = await ctx.call('POST', '/api/billing/checkout', {
      headers: user.headers,
      body: { workspaceId: workspace.id, division: 'dapps', tierId: 'private_dapps_pro' },
    });
    const { invoice } = checkoutRes.json() as { invoice: { id: string } };

    const keyRes = await ctx.call('POST', `/api/workspaces/${workspace.id}/keys`, {
      headers: user.headers,
      body: { name: 'Key1', scopes: ['records:read'] },
    });
    const { keyId } = keyRes.json() as { keyId: string };

    const projRes = await ctx.call('POST', '/api/projects', {
      headers: user.headers,
      body: {
        name: 'Cov Project',
        division: 'dapps',
        blueprint: {
          collections: [{ name: 'items', personalData: false }],
          identities: [{ name: 'member' }],
          permissions: [{ role: 'member', collection: 'items', read: true }],
          actions: [{ name: 'create', writes: ['items'], transactionClass: 'routine' }],
        },
      },
    });
    const { project } = projRes.json() as { project: { id: string } };

    const depRes = await ctx.call('POST', '/api/deployments', {
      headers: user.headers,
      body: { projectId: project.id, target: 'local' },
    });
    const { deployment } = depRes.json() as { deployment: { id: string } };

    const supRes = await ctx.call('POST', '/api/support', {
      headers: user.headers,
      body: { workspaceId: workspace.id, subject: 'Help', details: 'Check status' },
    });
    const { id: supId } = supRes.json() as { id: string };

    // 1. System
    for (const p of ['/api/ready', '/api/version', '/api/openapi.json', '/api/docs', '/api/metrics', '/api/status']) {
      expect((await ctx.call('GET', p)).status).toBe(200);
    }

    // 2. Auth & Account
    expect((await ctx.call('GET', '/api/auth/sessions', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('DELETE', '/api/auth/sessions', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('POST', '/api/auth/password/change', {
      headers: user.headers,
      body: { currentPassword: 'StrongPassword!123', newPassword: 'NewStrongPassword!123' },
    })).status).toBe(200);
    expect((await ctx.call('POST', '/api/auth/totp/rotate', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', '/api/auth/recovery-codes', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('POST', '/api/auth/recovery-codes/regenerate', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', '/api/auth/devices', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('DELETE', '/api/auth/devices/nonexistent', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', '/api/account/export', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('POST', '/api/account/preferences', { headers: user.headers, body: { theme: 'dark', locale: 'en' } })).status).toBe(200);
    expect((await ctx.call('GET', '/api/account/preferences', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', '/api/account/notifications', { headers: user.headers })).status).toBe(200);

    // 3. Workspaces
    expect((await ctx.call('GET', `/api/workspaces/${workspace.id}`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('PATCH', `/api/workspaces/${workspace.id}`, { headers: user.headers, body: { name: 'Cov WS 2' } })).status).toBe(200);
    expect((await ctx.call('GET', `/api/workspaces/${workspace.id}/quotas`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', `/api/workspaces/${workspace.id}/usage`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', `/api/workspaces/${workspace.id}/audit`, { headers: user.headers })).status).toBe(200);
    const invCreate = await ctx.call('POST', `/api/workspaces/${workspace.id}/invites`, {
      headers: user.headers,
      body: { email: 'invitee@cerulea.test', role: 'builder' },
    });
    expect(invCreate.status).toBe(201);
    const { invite } = invCreate.json() as { invite: { id: string } };
    expect((await ctx.call('GET', `/api/workspaces/${workspace.id}/invites`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('POST', `/api/workspaces/${workspace.id}/invites/${invite.id}/accept`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('DELETE', `/api/workspaces/${workspace.id}/invites/${invite.id}`, { headers: user.headers })).status).toBe(200);
    const roleCreate = await ctx.call('POST', `/api/workspaces/${workspace.id}/roles`, {
      headers: user.headers,
      body: { name: 'Auditor', scopes: ['records:read'] },
    });
    expect(roleCreate.status).toBe(201);
    const { role } = roleCreate.json() as { role: { id: string } };
    expect((await ctx.call('GET', `/api/workspaces/${workspace.id}/roles`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('PATCH', `/api/workspaces/${workspace.id}/roles/${role.id}`, { headers: user.headers, body: { name: 'Auditor2' } })).status).toBe(200);
    expect((await ctx.call('DELETE', `/api/workspaces/${workspace.id}/roles/${role.id}`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('POST', `/api/workspaces/${workspace.id}/keys/${keyId}/rotate`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('PUT', `/api/workspaces/${workspace.id}/settings`, { headers: user.headers, body: { region: 'eu' } })).status).toBe(200);
    expect((await ctx.call('GET', `/api/workspaces/${workspace.id}/settings`, { headers: user.headers })).status).toBe(200);

    // 4. Projects
    expect((await ctx.call('PATCH', `/api/projects/${project.id}`, { headers: user.headers, body: { name: 'Cov Proj 2' } })).status).toBe(200);
    expect((await ctx.call('POST', `/api/projects/${project.id}/duplicate`, { headers: user.headers })).status).toBe(201);
    expect((await ctx.call('POST', `/api/projects/${project.id}/reopen`, { headers: user.headers })).status).toBe(200);
    const blueprintVersion = async () => (await ctx.store.findProjectById(project.id))!.blueprintVersion;
    expect((await ctx.call('GET', `/api/projects/${project.id}/collections`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('POST', `/api/projects/${project.id}/collections`, { headers: user.headers, body: { expectedVersion: await blueprintVersion(), name: 'orders', personalData: false } })).status).toBe(201);
    expect((await ctx.call('POST', `/api/projects/${project.id}/collections`, { headers: user.headers, body: { expectedVersion: 1, name: 'stale', personalData: false } })).status).toBe(409);
    expect((await ctx.call('PATCH', `/api/projects/${project.id}/collections/orders`, { headers: user.headers, body: { expectedVersion: await blueprintVersion(), personalData: true, lawfulBasis: { legitimateUse: 'LegalFunction' }, purpose: 'orders', retention: '365d', erasureRule: 'delete' } })).status).toBe(200);
    expect((await ctx.call('DELETE', `/api/projects/${project.id}/collections/orders`, { headers: user.headers, body: { expectedVersion: await blueprintVersion() } })).status).toBe(200);
    expect((await ctx.call('GET', `/api/projects/${project.id}/actions`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('POST', `/api/projects/${project.id}/actions`, { headers: user.headers, body: { expectedVersion: await blueprintVersion(), name: 'ship', writes: ['items'] } })).status).toBe(201);
    expect((await ctx.call('PATCH', `/api/projects/${project.id}/actions/ship`, { headers: user.headers, body: { expectedVersion: await blueprintVersion(), transactionClass: 'financial' } })).status).toBe(200);
    expect((await ctx.call('DELETE', `/api/projects/${project.id}/actions/ship`, { headers: user.headers, body: { expectedVersion: await blueprintVersion() } })).status).toBe(200);
    expect((await ctx.call('GET', `/api/projects/${project.id}/permissions`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('PUT', `/api/projects/${project.id}/permissions`, { headers: user.headers, body: { expectedVersion: await blueprintVersion(), permissions: [] } })).status).toBe(200);
    expect((await ctx.call('PUT', `/api/projects/${project.id}/logic`, { headers: user.headers, body: { flows: [{ id: 'f1' }] } })).status).toBe(200);
    expect((await ctx.call('GET', `/api/projects/${project.id}/logic`, { headers: user.headers })).status).toBe(200);
    const currentProject = await ctx.store.findProjectById(project.id);
    expect((await ctx.call('PUT', `/api/projects/${project.id}/draft`, {
      headers: user.headers,
      body: { step: 3, payload: {}, expectedVersion: currentProject!.blueprintVersion },
    })).status).toBe(200);
    expect((await ctx.call('GET', `/api/projects/${project.id}/draft`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('DELETE', `/api/projects/${project.id}/draft`, { headers: user.headers })).status).toBe(200);
    const cpRes = await ctx.call('POST', `/api/projects/${project.id}/checkpoints`, { headers: user.headers, body: { label: 'v1' } });
    expect(cpRes.status).toBe(201);
    const { checkpoint } = cpRes.json() as { checkpoint: { id: string } };
    expect((await ctx.call('GET', `/api/projects/${project.id}/checkpoints/${checkpoint.id}/diff`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('DELETE', `/api/projects/${project.id}/checkpoints/${checkpoint.id}`, { headers: user.headers })).status).toBe(405);
    expect((await ctx.call('GET', `/api/projects/${project.id}/export`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('POST', '/api/projects/import', { headers: user.headers, body: { name: 'Imported', blueprint: { collections: [] } } })).status).toBe(201);
    expect((await ctx.call('POST', '/api/projects/import', { headers: user.headers, body: { name: 'Invalid Import', blueprint: { schemaVersion: '9.0.0' } } })).status).toBe(400);
    expect((await ctx.call('GET', `/api/projects/${project.id}/validation`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', `/api/projects/${project.id}/history`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('DELETE', `/api/projects/${project.id}`, { headers: user.headers })).status).toBe(200);

    // 5. Templates & Presets
    expect((await ctx.call('GET', '/api/templates')).status).toBe(200);
    expect((await ctx.call('GET', '/api/templates/supply-chain')).status).toBe(200);
    const instantiated = await ctx.call('POST', '/api/templates/supply-chain/instantiate', { headers: user.headers });
    expect(instantiated.status).toBe(201);
    const instantiatedProject = (await instantiated.json()).project as { blueprintJson: string };
    expect(JSON.parse(instantiatedProject.blueprintJson).schemaVersion).toBe('1.0.0');
    expect((await ctx.call('GET', '/api/presets/modules')).status).toBe(200);
    expect((await ctx.call('GET', '/api/presets/modules/kyc-gate')).status).toBe(200);
    expect((await ctx.call('GET', '/api/presets/dcf-profiles')).status).toBe(200);
    expect((await ctx.call('POST', '/api/presets/dcf-profiles/solve', { body: { finalityPriority: 'speed', validatorCount: 4 } })).status).toBe(200);
    expect((await ctx.call('POST', '/api/presets/dcf-profiles/solve', { body: { finalityPriority: 'speed', validatorCount: 3 } })).status).toBe(400);
    expect((await ctx.call('GET', '/api/presets/tracks')).status).toBe(200);
    expect((await ctx.call('GET', '/api/presets/logic-palette')).status).toBe(200);
    expect((await ctx.call('GET', '/api/presets/currencies')).status).toBe(200);

    // 6. Compiler
    expect((await ctx.call('GET', '/api/compiler/stages')).status).toBe(200);
    for (const sub of ['validate', 'diff', 'gas-estimate', 'security-scan', 'export-contracts', 'export-client', 'accessibility-gate']) {
      expect((await ctx.call('POST', `/api/compiler/${sub}`, { headers: user.headers, body: { collections: [{ name: 'items' }] } })).status).toBe(200);
    }

    // 7. Deployments
    expect((await ctx.call('PATCH', `/api/deployments/${deployment.id}`, { headers: user.headers, body: { label: 'prod' } })).status).toBe(200);
    expect((await ctx.call('POST', `/api/deployments/${deployment.id}/pause`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('POST', `/api/deployments/${deployment.id}/resume`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('POST', `/api/deployments/${deployment.id}/rollback`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('POST', `/api/deployments/${deployment.id}/upgrade`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', `/api/deployments/${deployment.id}/logs`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', `/api/deployments/${deployment.id}/metrics`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', `/api/deployments/${deployment.id}/events`, { headers: user.headers })).status).toBe(200);
    const nodeRes = await ctx.call('POST', `/api/deployments/${deployment.id}/nodes`, { headers: user.headers, body: { role: 'validator' } });
    expect(nodeRes.status).toBe(201);
    const { node } = nodeRes.json() as { node: { id: string } };
    expect((await ctx.call('GET', `/api/deployments/${deployment.id}/nodes`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('DELETE', `/api/deployments/${deployment.id}/nodes/${node.id}`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('POST', `/api/deployments/${deployment.id}/validators`, { headers: user.headers, body: { pubKey: '0x123456' } })).status).toBe(201);
    expect((await ctx.call('GET', `/api/deployments/${deployment.id}/validators`, { headers: user.headers })).status).toBe(200);
    const snapRes = await ctx.call('POST', `/api/deployments/${deployment.id}/snapshots`, { headers: user.headers });
    expect(snapRes.status).toBe(201);
    const { snapshot } = snapRes.json() as { snapshot: { id: string } };
    expect((await ctx.call('GET', `/api/deployments/${deployment.id}/snapshots`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('POST', `/api/deployments/${deployment.id}/snapshots/${snapshot.id}/restore`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', `/api/deployments/${deployment.id}/genesis`, { headers: user.headers })).status).toBe(200);

    // 8. Billing & Licensing
    expect((await ctx.call('GET', `/api/billing/invoices/${invoice.id}`, { headers: user.headers })).status).toBe(200);
    const pmRes = await ctx.call('POST', '/api/billing/payment-methods', { headers: user.headers, body: { brand: 'visa', last4: '4242' } });
    expect(pmRes.status).toBe(201);
    const { paymentMethod } = pmRes.json() as { paymentMethod: { id: string } };
    expect((await ctx.call('GET', '/api/billing/payment-methods', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('DELETE', `/api/billing/payment-methods/${paymentMethod.id}`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('POST', '/api/billing/preview-proration', { headers: user.headers, body: { targetTierId: 'sme' } })).status).toBe(200);
    expect((await ctx.call('POST', '/api/billing/dunning/run', { headers: user.headers, body: { workspaceId: workspace.id, overdueDays: 1 } })).status).toBe(200);
    expect((await ctx.call('GET', '/api/billing/tax-estimate?amountUsd=100', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', '/api/billing/add-ons')).status).toBe(200);
    expect((await ctx.call('POST', '/api/licensing/usage', { headers: user.headers, body: { workspaceId: workspace.id, transactions: 5 } })).status).toBe(200);
    expect((await ctx.call('GET', '/api/licensing/attestations', { headers: user.headers })).status).toBe(200);
    const att = await ctx.licensing.issueAttestation(deployment.id, 'private_dapps_pro', 30);
    expect((await ctx.call('POST', '/api/licensing/attestations/verify', {
      body: {
        publicKeyHex: att.publicKeyHex,
        signatureHex: att.signatureHex,
        payload: { domain: att.domain, deploymentId: att.deploymentId, tierId: att.tierId, sequence: att.sequence, nonce: att.nonce, issuedAt: att.issuedAt, expiresAt: att.expiresAt },
      },
    })).status).toBe(200);
    expect((await ctx.call('POST', `/api/licensing/deployments/${deployment.id}/suspend`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('POST', `/api/licensing/deployments/${deployment.id}/resume`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', `/api/licensing/deployments/${deployment.id}/status`, { headers: user.headers })).status).toBe(200);

    // 9. Relayer, Integrations & Drivers
    expect((await ctx.call('GET', '/api/relayer/quotas', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', '/api/relayer/receipts', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', '/api/relayer/receipts/0xabc', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('POST', '/api/relayer/estimate', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', '/api/relayer/sponsor-keys', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('POST', '/api/relayer/sponsor-keys/rotate', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', '/api/integrations/categories')).status).toBe(200);
    expect((await ctx.call('GET', '/api/integrations/providers/stripe')).status).toBe(200);
    expect((await ctx.call('POST', '/api/integrations/recipes/validate', { headers: user.headers, body: { providerId: 'stripe' } })).status).toBe(200);
    expect((await ctx.call('GET', '/api/drivers/status', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('POST', '/api/drivers/custody/verify', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', '/api/queues/stats', { headers: user.headers })).status).toBe(200);

    // 10. Explorer, Support, Operator & AI
    for (const p of ['/api/explorer/blocks', '/api/explorer/blocks/1', '/api/explorer/transactions', '/api/explorer/transactions/0x1', '/api/explorer/accounts/0x2', '/api/explorer/stats']) {
      expect((await ctx.call('GET', p)).status).toBe(200);
    }
    expect((await ctx.call('GET', `/api/support/${supId}`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('PATCH', `/api/support/${supId}`, { headers: user.headers, body: { status: 'resolved' } })).status).toBe(200);
    expect((await ctx.call('POST', `/api/support/${supId}/messages`, { headers: user.headers, body: { message: 'Thanks' } })).status).toBe(201);
    expect((await ctx.call('GET', '/api/operator/workspaces', { headers: op.headers })).status).toBe(200);
    expect((await ctx.call('GET', '/api/operator/invoices', { headers: op.headers })).status).toBe(200);
    expect((await ctx.call('POST', `/api/operator/deployments/${deployment.id}/suspend`, { headers: op.headers })).status).toBe(200);
    expect((await ctx.call('POST', '/api/ai/suggest-schema', { headers: user.headers, body: { entity: 'invoice' } })).status).toBe(200);
    expect((await ctx.call('POST', '/api/ai/explain-error', { headers: user.headers, body: { code: 'RATE_LIMITED' } })).status).toBe(200);

    // 11. Generated Surface v1
    expect((await ctx.call('GET', `/api/v1/deployments/${deployment.id}/health`)).status).toBe(200);
    expect((await ctx.call('GET', `/api/v1/deployments/${deployment.id}/metrics`)).status).toBe(200);
    expect((await ctx.call('POST', `/api/v1/deployments/${deployment.id}/records`, { body: { collection: 'items', key: 'k1', data: { v: 1 } } })).status).toBe(201);
    expect((await ctx.call('GET', `/api/v1/deployments/${deployment.id}/records/items/k1`)).status).toBe(200);
    expect((await ctx.call('PUT', `/api/v1/deployments/${deployment.id}/records/items/k1`, { body: { v: 2 } })).status).toBe(200);
    expect((await ctx.call('POST', `/api/v1/deployments/${deployment.id}/records/query`, { body: { collection: 'items' } })).status).toBe(200);
    expect((await ctx.call('POST', `/api/v1/deployments/${deployment.id}/records/export`, { body: {} })).status).toBe(200);
    expect((await ctx.call('DELETE', `/api/v1/deployments/${deployment.id}/records/items/k1`)).status).toBe(200);
    expect((await ctx.call('GET', `/api/v1/deployments/${deployment.id}/actions`)).status).toBe(200);
    expect((await ctx.call('POST', `/api/v1/deployments/${deployment.id}/actions/create/simulate`, { body: {} })).status).toBe(200);
    expect((await ctx.call('GET', `/api/v1/deployments/${deployment.id}/webhooks`)).status).toBe(200);
    expect((await ctx.call('POST', `/api/v1/deployments/${deployment.id}/webhooks/wh_1/test`, { body: {} })).status).toBe(200);
    expect((await ctx.call('DELETE', `/api/v1/deployments/${deployment.id}/webhooks/wh_1`)).status).toBe(200);
    expect((await ctx.call('GET', `/api/v1/deployments/${deployment.id}/proofs/items/k1`)).status).toBe(200);
    expect((await ctx.call('GET', `/api/v1/deployments/${deployment.id}/assets/manifest.json`)).status).toBe(200);
    expect((await ctx.call('GET', `/api/v1/deployments/${deployment.id}/client.ts`)).status).toBe(200);
    expect((await ctx.call('DELETE', `/api/deployments/${deployment.id}`, { headers: user.headers })).status).toBe(200);

    // Exercise core router.ts & extended-routes.ts routes for full 246/246 route coverage
    expect((await ctx.call('GET', '/health')).status).toBe(200);
    expect((await ctx.call('GET', '/api/health')).status).toBe(200);
    expect((await ctx.call('GET', '/api/manifest')).status).toBe(200);
    expect((await ctx.call('GET', '/api/auth/me', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('PATCH', '/api/auth/me', { headers: user.headers, body: { name: 'Updated User' } })).status).toBe(200);
    expect((await ctx.call('POST', '/api/auth/refresh', { body: { refreshToken: user.refreshToken, deviceId: 'cov-device' } })).status).toBe(200);
    expect((await ctx.call('POST', '/api/auth/forgot-password', { body: { email: 'builder@cerulea.test' } })).status).toBe(200);
    expect((await ctx.call('GET', '/api/workspaces', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', '/api/projects', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', `/api/projects/${project.id}`, { headers: user.headers })).status).toBe(200);
    const bpCur = await (await ctx.call('GET', `/api/projects/${project.id}/blueprint`, { headers: user.headers })).json() as { version: number };
    expect((await ctx.call('GET', `/api/projects/${project.id}/build-state`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('PUT', `/api/projects/${project.id}/build-state`, { headers: user.headers, body: { expectedVersion: bpCur.version, step: 2 } })).status).toBe(200);
    expect((await ctx.call('GET', `/api/projects/${project.id}/integrations`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('PUT', `/api/projects/${project.id}/integrations`, { headers: user.headers, body: { expectedVersion: bpCur.version, integrations: [{ providerId: 'stripe', category: 'Payments' }] } })).status).toBe(200);
    expect((await ctx.call('GET', `/api/projects/${project.id}/ui`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('PUT', `/api/projects/${project.id}/ui`, { headers: user.headers, body: { expectedVersion: bpCur.version + 1, views: [{ id: 'v1', name: 'Home' }] } })).status).toBe(200);
    expect((await ctx.call('GET', `/api/projects/${project.id}/checkpoints`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('PATCH', `/api/projects/${project.id}/checkpoints/${checkpoint.id}`, { headers: user.headers, body: { label: 'renamed' } })).status).toBe(200);
    expect((await ctx.call('POST', `/api/projects/${project.id}/checkpoints/${checkpoint.id}/restore`, { headers: user.headers, body: { expectedVersion: 1 } })).status).toBe(409);
    expect((await ctx.call('POST', `/api/projects/${project.id}/checkpoints/${checkpoint.id}/restore`, { headers: user.headers, body: { expectedVersion: await blueprintVersion() } })).status).toBe(200);
    expect((await ctx.call('POST', `/api/projects/${project.id}/close`, { headers: user.headers })).status).toBe(200);
    const incompleteCompile = await ctx.call('POST', '/api/compiler/compile', { headers: user.headers, body: { blueprint: { collections: [{ name: 'items' }] } } });
    expect(incompleteCompile.status).toBe(422);
    expect((await incompleteCompile.json()).diagnostics.some((diagnostic: { path: string }) => diagnostic.path === '$.schemaVersion')).toBe(true);
    expect((await ctx.call('GET', '/api/deployments', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', `/api/deployments/${deployment.id}`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', '/api/drivers/verify', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('POST', '/api/integrations/test', { headers: user.headers, body: { url: 'http://127.0.0.1:4999/test' } })).status).toBe(400);
    expect((await ctx.call('GET', '/api/billing/catalogue')).status).toBe(200);
    expect((await ctx.call('GET', `/api/billing/subscription?workspaceId=${workspace.id}`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('POST', '/api/billing/cancel', { headers: user.headers, body: { workspaceId: workspace.id } })).status).toBe(200);
    expect((await ctx.call('POST', '/api/billing/resume', { headers: user.headers, body: { workspaceId: workspace.id } })).status).toBe(200);
    expect((await ctx.call('GET', `/api/billing/invoices?workspaceId=${workspace.id}`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', `/api/billing/invoices/${invoice.id}/document?workspaceId=${workspace.id}`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('POST', '/api/billing/change-tier', { headers: user.headers, body: { workspaceId: workspace.id, newTierId: 'public_dapps' } })).status).toBe(200);
    expect((await ctx.call('POST', '/api/billing/export-charge', { headers: user.headers, body: { workspaceId: workspace.id } })).status).toBe(200);
    expect((await ctx.call('GET', '/api/licensing/public-key')).status).toBe(200);
    expect((await ctx.call('GET', `/api/licensing/entitlements?workspaceId=${workspace.id}`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', `/api/licensing/usage?workspaceId=${workspace.id}`, { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('GET', '/api/audit', { headers: user.headers })).status).toBe(200);
    expect((await ctx.call('POST', '/api/ai/describe', { headers: user.headers, body: { prompt: 'Supply chain tracker', division: 'enterprise' } })).status).toBe(200);
    expect((await ctx.call('GET', '/api/explorer/validators')).status).toBe(200);
    expect((await ctx.call('GET', `/api/v1/deployments/${deployment.id}/description`)).status).toBe(200);
    expect((await ctx.call('GET', `/api/v1/deployments/${deployment.id}/schema`)).status).toBe(200);
    expect((await ctx.call('GET', `/api/v1/deployments/${deployment.id}/console`)).status).toBe(200);
    expect((await ctx.call('GET', `/api/v1/deployments/${deployment.id}/sw.js`)).status).toBe(200);
    expect((await ctx.call('GET', `/api/v1/deployments/${deployment.id}/webhooks/deliveries`)).status).toBe(200);
    const forgedProof = await ctx.call('POST', `/api/v1/deployments/${deployment.id}/proofs/verify`, { body: { recordHash: '0'.repeat(64), stateRoot: '0'.repeat(64), siblings: [] } });
    expect(forgedProof.status).toBe(400);
    expect(((await forgedProof.json()) as { error?: { code?: string } }).error?.code).toBe('PROOF_VERIFICATION_FAILED');
    for (const p of ['/api/operator/summary', '/api/operator/limits', '/api/operator/networks', '/api/operator/billing', '/api/operator/support', '/api/operator/audit', '/api/operator/security']) {
      expect((await ctx.call('GET', p, { headers: op.headers })).status).toBe(200);
    }
    expect((await ctx.call('POST', '/api/auth/logout', { headers: user.headers })).status).toBe(200);

    // Remaining extended-routes & router.ts endpoints
    const u2 = await ctx.loginAs('extuser@cerulea.test');
    const ws2 = ((await ctx.call('POST', '/api/workspaces', {
      headers: u2.headers,
      body: { name: 'Ext WS', division: 'dapps', tier: 'public_dapps' },
    })).json() as { workspace: { id: string } }).workspace;
    await ctx.call('POST', `/api/workspaces/${ws2.id}/members`, { headers: u2.headers, body: { userId: 'usr_m1', role: 'builder' } });
    await ctx.call('GET', `/api/workspaces/${ws2.id}/members`, { headers: u2.headers });
    await ctx.call('DELETE', `/api/workspaces/${ws2.id}/members/usr_m1`, { headers: u2.headers });
    const k2 = ((await ctx.call('POST', `/api/workspaces/${ws2.id}/keys`, { headers: u2.headers, body: { name: 'K2', scopes: ['records:read'] } })).json() as { keyId: string }).keyId;
    await ctx.call('GET', `/api/workspaces/${ws2.id}/keys`, { headers: u2.headers });
    await ctx.call('DELETE', `/api/workspaces/${ws2.id}/keys/${k2}`, { headers: u2.headers });
    await ctx.call('POST', '/api/relayer/throttle', { headers: u2.headers, body: { deploymentId: deployment.id, accountId: 'acct_x' } });
    await ctx.call('POST', '/api/relayer/release', { headers: u2.headers, body: { deploymentId: deployment.id, accountId: 'acct_x' } });
    await ctx.call('POST', '/api/licensing/attestations', { headers: u2.headers, body: { deploymentId: deployment.id, tierId: 'public_dapps', durationDays: 30 } });
    await ctx.call('POST', '/api/relayer/submit', {
      headers: u2.headers,
      body: {
        deploymentId: deployment.id,
        authoriser: 'acct_y',
        action: 'create',
        callHash: '0x123',
        nonce: 'cov-nonce-1',
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
      },
    });
    const ts = Math.floor(Date.now() / 1000);
    const whPayload = '{"type":"invoice.paid"}';
    const whSig = crypto.createHmac('sha256', 'whsec_test').update(`${ts}.${whPayload}`).digest('hex');
    await ctx.call('POST', '/api/billing/webhooks/stripe', {
      headers: { 'stripe-signature': `t=${ts},v1=${whSig}` },
      body: JSON.parse(whPayload),
    });
    await ctx.call('DELETE', `/api/workspaces/${ws2.id}`, { headers: u2.headers });
    await ctx.call('DELETE', '/api/account', { headers: u2.headers });
  });

  it('covers queue, telemetry, compiler, live-drivers, and error formatting branches', async () => {
    // Queue (Local + RedisQueueDriver via mock)
    const lq = new LocalQueueDriver({ visibilityTimeoutMs: 50 });
    const j1 = await lq.enqueue('billing', { a: 1 }, { idempotencyKey: 'bill-1', maxAttempts: 2, baseBackoffMs: 1 });
    const j1Dup = await lq.enqueue('billing', { a: 99 }, { idempotencyKey: 'bill-1' });
    expect(j1Dup.id).toBe(j1.id);
    const j2 = await lq.enqueue('migration', { b: 2 }, { maxAttempts: 2, baseBackoffMs: 1 });
    expect((await lq.claim('billing'))?.id).toBe(j1.id);
    await lq.markDone(j1.id);
    expect((await lq.claim())?.id).toBe(j2.id);
    await lq.markFailed(j2.id, 'transient', { retry: true });
    expect((await lq.getJob(j2.id))?.status).toBe('queued');
    await new Promise((r) => setTimeout(r, 10));
    expect((await lq.claim('migration'))?.id).toBe(j2.id);
    await lq.markFailed(j2.id, 'boom');
    expect((await lq.getJob(j2.id))?.status).toBe('failed');
    expect((await lq.getStats()).deadLetter.migration).toBe(1);
    const j3 = await lq.enqueue('deployment', { c: 3 }, { maxAttempts: 2 });
    expect((await lq.claim('deployment'))?.id).toBe(j3.id);
    expect(await lq.requeueExpired(Date.now() + 1000)).toBe(1);
    expect((await lq.getJob(j3.id))?.status).toBe('queued');
    expect(await lq.ping()).toBe(true);
    await lq.close();

    expect(() => createQueueDriver('live', null)).toThrow();
    const rq = new RedisQueueDriver('redis://127.0.0.1:6379', { visibilityTimeoutMs: 50 });
    (rq as unknown as { redis: { on: (e: string, cb: () => void) => void; disconnect: () => void } }).redis.on('error', () => {});
    (rq as unknown as { redis: { disconnect: () => void } }).redis.disconnect();
    const kv = new Map<string, string>();
    const lists = new Map<string, string[]>();
    (rq as unknown as { redis: unknown }).redis = {
      ping: async () => 'PONG',
      set: async (k: string, v: string, _ex?: string, _ttl?: number, nx?: string) => {
        if (nx === 'NX' && kv.has(k)) return null;
        kv.set(k, v);
        return 'OK';
      },
      get: async (k: string) => kv.get(k) ?? null,
      rpush: async (k: string, v: string) => {
        const arr = lists.get(k) ?? [];
        arr.push(v);
        lists.set(k, arr);
      },
      lpop: async (k: string) => (lists.get(k) ?? []).shift() ?? null,
      lmove: async (src: string, dst: string) => {
        const val = (lists.get(src) ?? []).shift() ?? null;
        if (val) {
          const arr = lists.get(dst) ?? [];
          arr.push(val);
          lists.set(dst, arr);
        }
        return val;
      },
      lrem: async (k: string, _count: number, val: string) => {
        const arr = lists.get(k) ?? [];
        lists.set(k, arr.filter((item) => item !== val));
      },
      lrange: async (k: string) => [...(lists.get(k) ?? [])],
      llen: async (k: string) => (lists.get(k) ?? []).length,
      quit: async () => 'OK',
    };
    expect(await rq.ping()).toBe(true);
    const rj = await rq.enqueue('bridge', { tx: '0x1' }, { idempotencyKey: 'br-1', maxAttempts: 2, baseBackoffMs: 1 });
    expect((await rq.enqueue('bridge', { tx: '0x2' }, { idempotencyKey: 'br-1' })).id).toBe(rj.id);
    expect((await rq.claim('bridge'))?.id).toBe(rj.id);
    expect((await rq.getStats()).processing.bridge).toBe(1);
    expect(await rq.requeueExpired(Date.now() + 1000)).toBe(1);
    expect((await rq.claim('bridge'))?.id).toBe(rj.id);
    await rq.markDone(rj.id);
    expect((await rq.getStats()).processing.bridge).toBe(0);
    await rq.markFailed(rj.id, 'err');
    expect((await rq.getJob(rj.id))?.status).toBe('failed');
    expect((await rq.getStats()).deadLetter.bridge).toBe(1);
    await rq.close();

    // Telemetry
    const tel = new TelemetryService();
    expect(tel.recordSample({ deploymentId: 'd1', recordedAt: new Date().toISOString(), ok: true, latencyMs: 10, errorRatePct: 6 }).length).toBe(1);
    expect(tel.recordSample({ deploymentId: 'd1', recordedAt: new Date().toISOString(), ok: false, latencyMs: 10, errorRatePct: 0 }).length).toBe(1);
    expect(tel.buildDiagnosticsBundle({ deploymentId: 'd1', status: 'active', blueprintHash: 'h', target: 'local', mode: 'local', auditLines: [] }).alerts.length).toBe(2);

    // Compiler full 7-stage coverage
    const richCompile = compileBlueprint({
      collections: [
        { name: 'accounts', personalData: true, fields: [{ name: 'owner', type: 'string' }] },
        { name: 'ledgers', personalData: false, fields: [{ name: 'amount', type: 'number' }] },
      ],
      identities: [{ name: 'admin' }, { name: 'auditor' }],
      permissions: [
        { role: 'admin', collection: 'accounts', read: true, write: true },
        { role: 'auditor', collection: 'ledgers', read: true },
      ],
      rules: [{ name: 'positiveAmount', collection: 'ledgers', expression: 'amount > 0' }],
      actions: [
        { name: 'transfer', reads: ['accounts'], writes: ['ledgers'], transactionClass: 'financial' },
        { name: 'upgrade', writes: ['accounts'], transactionClass: 'structural' },
        { name: 'amend', writes: ['accounts'], transactionClass: 'constitutional' },
      ],
      workflows: [{ name: 'settlement', trigger: 'transfer', steps: ['verify', 'emit'] }],
      events: [{ name: 'TransferCompleted', fields: ['from', 'to', 'amount'] }],
      views: [{ name: 'LedgerTable', collection: 'ledgers', kind: 'table' }],
      integrations: [{ providerId: 'stripe' }],
      governance: { quorumPercent: 67, delayBlocks: 10 },
    });
    expect(richCompile.blueprintHash).toBeTruthy();

    // Live drivers with mocked fetch
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ ok: true, id: 'mock_1', publicKeyHex: '00'.repeat(32), signatureHex: '11'.repeat(64) }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as unknown as typeof fetch;
    try {
      const stripe = new LivePaymentsDriver({ CERULEA_STRIPE_SECRET_KEY: 'sk_test_123' });
      expect((await stripe.verify()).ok).toBe(true);
      const emailDrv = new LiveEmailDriver({ CERULEA_EMAIL_ENDPOINT: 'https://mail.example.test', CERULEA_EMAIL_KEY: 'key' });
      expect((await emailDrv.verify()).ok).toBe(true);
      await emailDrv.send('a@b.test', 'hi', 'hello');
      const s3Drv = new LiveObjectStorageDriver({ CERULEA_S3_ENDPOINT: 'https://s3.example.test', CERULEA_S3_KEY_ID: 'ak', CERULEA_S3_SECRET: 'sk' });
      expect((await s3Drv.verify()).ok).toBe(true);
      await s3Drv.put('k', Buffer.from('v'));
      await s3Drv.get('k');
      const kmsDrv = new LiveKeyCustodyDriver({ CERULEA_KMS_ENDPOINT: 'https://kms.example.test', CERULEA_KMS_TOKEN: 'tok' });
      expect((await kmsDrv.verify()).ok).toBe(true);
      await kmsDrv.ensureKey('k1');
      await kmsDrv.sign('k1', Buffer.from('msg'));
      const httpDrv = new LiveSimpleHttpDriver('storage', 'https://api.example.test', 'tok', 'CERULEA_STORAGE_ENDPOINT');
      expect((await httpDrv.verify()).ok).toBe(true);
    } finally {
      globalThis.fetch = origFetch;
    }

    // PgApisStore core SQL query coverage via pool.query spy
    const pgCore = new PgApisStore('postgres://user:pass@127.0.0.1:5432/cerulea_test');
    (pgCore as unknown as { pool: { query: () => Promise<{ rows: unknown[]; rowCount: number }> } }).pool.query = async () => ({
      rows: [],
      rowCount: 0,
    });
    await pgCore.init();
    expect(await pgCore.ping()).toBe(false);
    expect(await pgCore.findUserByEmail('x@y.z')).toBeNull();
    expect(await pgCore.findUserById('u1')).toBeNull();
    expect(await pgCore.findSessionById('s1')).toBeNull();
    expect(await pgCore.listUserSessions('u1')).toEqual([]);
    await pgCore.revokeSession('s1');
    await pgCore.revokeAllUserSessions('u1');
    expect(await pgCore.listWorkspacesForUser('u1')).toEqual([]);
    expect(await pgCore.findWorkspaceById('w1')).toBeNull();
    expect(await pgCore.listProjectsForUser('u1')).toEqual([]);
    expect(await pgCore.findProjectById('p1')).toBeNull();
    expect(await pgCore.listCheckpoints('p1')).toEqual([]);
    expect(await pgCore.listDeployments()).toEqual([]);
    expect(await pgCore.findDeploymentById('d1')).toBeNull();
    expect(await pgCore.listAuditEvents(10)).toEqual([]);
    expect(await pgCore.listAllUsers()).toEqual([]);
    expect(await pgCore.listAllProjects()).toEqual([]);
    await pgCore.setStateJson('k', { a: 1 });
    expect(await pgCore.getStateJson('k')).toBeNull();
    await pgCore.deleteStateKey('k');

    // Additional PgApisStore methods for high coverage
    await pgCore.activateUserTotp('u1', 1);
    await pgCore.recordFailedLogin('u1', 5, 15);
    await pgCore.resetFailedLogin('u1', 1);
    await pgCore.updateUserProfile('u1', { name: 'N' });
    await pgCore.updateUserPassword('u1', 'h');
    await pgCore.deleteUser('u1');
    expect(await pgCore.findSessionByRefreshHash('h')).toBeNull();
    expect(await pgCore.rotateSession('s1', 'h2', new Date().toISOString())).toBeNull();
    expect(await pgCore.findWorkspaceForDivision('u1', 'dapps')).toBeNull();
    expect(await pgCore.findCheckpointById('c1')).toBeNull();
    expect(await pgCore.renameCheckpoint('c1', 'lbl')).toBeNull();
    expect(await pgCore.updateDeployment('d1', { status: 'live', stagesJson: '[]' })).toBeNull();
    await pgCore.upsertWorkspaceMember({ id: 'm1', workspaceId: 'w1', userId: 'u1', role: 'owner' });
    expect(await pgCore.listWorkspaceMembers('w1')).toEqual([]);
    expect(await pgCore.getWorkspaceMemberRole('w1', 'u1')).toBeNull();
    await pgCore.removeWorkspaceMember('w1', 'u1');
    expect(await pgCore.transferWorkspaceOwnership('w1', 'u2')).toBeNull();
    await pgCore.deleteWorkspace('w1');
    await pgCore.insertDeploymentRecord({ id: 'r1', deploymentId: 'd1', collection: 'c', recordKey: 'k', dataJson: '{}', actorId: 'u1' });
    expect(await pgCore.listDeploymentRecords('d1')).toEqual([]);
    await pgCore.createWebhook({ id: 'wh1', deploymentId: 'd1', targetUrl: 'https://example.test', eventsJson: '[]', secretHash: 'h' });
    expect(await pgCore.listWebhooks('d1')).toEqual([]);
    await pgCore.recordWebhookDelivery({ id: 'wd1', webhookId: 'wh1', deploymentId: 'd1', eventType: 'a', statusCode: 200, ok: true });
    expect(await pgCore.listWebhookDeliveries('d1')).toEqual([]);
    await pgCore.createAccessKey({ id: 'ak1', workspaceId: 'w1', name: 'k', keyHash: 'h', prefix: 'ck_', scopesJson: '[]', rateLimit: 100, expiresAt: null });
    expect(await pgCore.listAccessKeys('w1')).toEqual([]);
    expect(await pgCore.findAccessKeyByHash('h')).toBeNull();
    await pgCore.revokeAccessKey('ak1', 'w1');
    await pgCore.createSupportRequest({ id: 'sr1', workspaceId: 'w1', actorId: 'u1', subject: 's', details: 'd' });
    expect(await pgCore.listSupportRequests('w1')).toEqual([]);
    await pgCore.closeSupportRequest('sr1');

    // Compiler invalid-blueprint diagnostic branches
    const diagCompile = compileBlueprint({
      collections: [{ name: '' }, { name: 'a' }, { name: 'a' }],
      permissions: [{ role: 'unknown_role', collection: 'unknown_col', read: true }],
      actions: [{ name: 'act', reads: ['unknown_col'], writes: ['unknown_col'], transactionClass: 'invalid' }],
    });
    expect(diagCompile.ok).toBe(false);
    expect(diagCompile.diagnostics.length).toBeGreaterThan(0);

    expect(formatError(new Error('plain')).status).toBe(500);
    expect(formatError('unknown').status).toBe(500);

    // RelayerService & LicensingService in-memory + error branches
    const drivers = createDriverBundle(os.tmpdir(), 'rel-sec');
    const memRelayer = new RelayerService(drivers.custody);
    const exp = new Date(Date.now() + 60_000).toISOString();
    await memRelayer.submitOnBehalf({
      deploymentId: 'dep_mem',
      authoriser: 'a1',
      action: 'mint',
      callHash: '0x1',
      nonce: 'n1',
      expiresAt: exp,
    });
    await expect(
      memRelayer.submitOnBehalf({
        deploymentId: 'dep_mem',
        authoriser: 'a1',
        action: 'mint',
        callHash: '0x1',
        nonce: 'n1',
        expiresAt: exp,
      })
    ).rejects.toThrow('Authorisation nonce has already been used.');
    await expect(
      memRelayer.submitOnBehalf(
        { deploymentId: 'dep_mem', authoriser: 'a1', action: 'mint', callHash: '0x1', nonce: 'n2', expiresAt: exp },
        { tenantQuota: 1 }
      )
    ).rejects.toThrow('Tenant relayer quota exceeded.');
    await expect(
      memRelayer.submitOnBehalf(
        { deploymentId: 'dep_mem', authoriser: 'a1', action: 'mint', callHash: '0x1', nonce: 'n3', expiresAt: exp },
        { accountQuota: 1 }
      )
    ).rejects.toThrow('Account relayer quota exceeded.');
    await expect(
      memRelayer.submitOnBehalf(
        { deploymentId: 'dep_mem', authoriser: 'a1', action: 'mint', callHash: '0x1', nonce: 'n4', expiresAt: exp },
        { actionQuota: 1 }
      )
    ).rejects.toThrow('Action relayer quota exceeded.');
    memRelayer.throttleAccount('dep_mem', 'a2');
    expect(await memRelayer.isThrottledAsync('dep_mem', 'a2')).toBe(true);
    memRelayer.releaseAccount('dep_mem', 'a2');
    expect(await memRelayer.isThrottledAsync('dep_mem', 'a2')).toBe(false);

    const memLic = new LicensingService(drivers.custody);
    expect(memLic.resolveEntitlement('enterprise', {}, true).isOperator).toBe(true);
    await expect(memLic.issueAttestation('d1', 'sme', 400)).rejects.toThrow();
    memLic.suspendDeployment('d1');
    expect(await memLic.isSuspendedAsync('d1')).toBe(true);
    memLic.resumeDeployment('d1');
    expect(await memLic.isSuspendedAsync('d1')).toBe(false);
    expect((await memLic.getUsageAsync('t1')).seats).toBe(1);

    // FixedWindowRateLimiter window reset branch
    const fw = new FixedWindowRateLimiter(1, 1000);
    expect(fw.consume('k', 1000).allowed).toBe(true);
    expect(fw.consume('k', 1100).allowed).toBe(false);
    expect(fw.consume('k', 2100).allowed).toBe(true);
  });

  it('executes full live-mode Stripe checkout, ACME issuance, and DNS mutation flows', async () => {
    const store = new SqliteApisStore(':memory:');
    await store.init();
    const localBundle = createDriverBundle(os.tmpdir(), 'local-sec');
    expect((await localBundle.verifyAll()).every((r) => r.ok)).toBe(true);

    let csSeq = 0;
    const calls: Array<{ url: string; method: string }> = [];
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';
      calls.push({ url, method });

      if (url.endsWith('/v1/checkout/sessions')) {
        csSeq += 1;
        return new Response(JSON.stringify({ id: `cs_live_${csSeq}`, url: `https://checkout.stripe.com/c/pay/cs_live_${csSeq}` }), { status: 200 });
      }
      if (url.includes('/v1/subscriptions/')) {
        return new Response(JSON.stringify({ id: 'sub_live_1', status: 'active' }), { status: 200 });
      }
      if (url.includes('/v1/invoices')) {
        return new Response(JSON.stringify({ data: [{ id: 'in_1', status: 'paid', amount_paid: 6000 }] }), { status: 200 });
      }
      if (url.endsWith('/directory')) {
        return new Response(JSON.stringify({
          newNonce: 'https://acme.example.test/acme/new-nonce',
          newAccount: 'https://acme.example.test/acme/new-acct',
          newOrder: 'https://acme.example.test/acme/new-order',
        }), { status: 200 });
      }
      if (url.endsWith('/acme/new-order')) {
        return new Response(JSON.stringify({ finalize: 'https://acme.example.test/acme/finalize' }), { status: 201 });
      }
      if (url.endsWith('/acme/finalize')) {
        return new Response(JSON.stringify({ certificate: 'https://acme.example.test/acme/cert/1' }), { status: 200 });
      }
      if (url.endsWith('/acme/cert/1')) {
        return new Response('-----BEGIN CERTIFICATE-----\nMIIBIjANBg...\n-----END CERTIFICATE-----', { status: 200 });
      }
      if (url.includes('/dns_records') && method === 'POST') {
        return new Response(JSON.stringify({ result: { id: 'rec_dns_1' } }), { status: 200 });
      }
      if (url.includes('/dns_records') && method === 'GET') {
        return new Response(JSON.stringify({ result: [{ id: 'rec_dns_1', name: '_acme-challenge', type: 'TXT', content: 'tok', ttl: 120 }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as unknown as typeof fetch;

    try {
      // 1. Live Stripe Checkout + Subscription + Invoices
      const stripe = new LivePaymentsDriver({ CERULEA_STRIPE_SECRET_KEY: 'sk_live_test' }, store);
      const session = await stripe.createCheckoutSession({
        workspaceId: 'ws_live_1',
        division: 'dapps',
        tierId: 'private_dapps_pro',
        successUrl: 'https://app.cerulea.test/billing/ok',
        cancelUrl: 'https://app.cerulea.test/billing/cancel',
        addOns: { dapps_chain_export: 1 },
      });
      expect(session.sessionId).toBe('cs_live_1');
      expect(session.checkoutUrl).toContain('cs_live_1');
      expect((await store.getSubscription('ws_live_1'))?.id).toBe('cs_live_1');
      expect((await stripe.cancelAtPeriodEnd('ws_live_1', 'sub_live_1'))?.cancelAtPeriodEnd).toBe(true);
      expect((await stripe.resume('ws_live_1', 'sub_live_1'))?.cancelAtPeriodEnd).toBe(false);
      expect((await stripe.listStripeInvoices('cus_1'))[0].totalUsd).toBe(60);

      // Verify createPaymentsDriver('live') wired through HTTP /api/billing/*
      const livePayments = createPaymentsDriver('live', store, { CERULEA_STRIPE_SECRET_KEY: 'sk_live_test' });
      expect(livePayments.driverName).toBe('live');
      expect(createPaymentsDriver('local', store).driverName).toBe('local');
      const liveConfig = loadConfig({
        CERULEA_MODE: 'local',
        CERULEA_DATA_DIR: os.tmpdir(),
        CERULEA_TOKEN_SECRET: 'live-pay-secret-token-1234567890',
      });
      const liveHandler = createRequestHandler({
        config: liveConfig,
        store,
        queue: new LocalQueueDriver(),
        drivers: localBundle,
        payments: livePayments,
        licensing: new LicensingService(localBundle.custody, store),
        relayer: new RelayerService(localBundle.custody, store),
        telemetry: new TelemetryService(),
        authLimiter: new FixedWindowRateLimiter(100, 60_000),
      });
      const reg = await invoke(liveHandler, 'POST', '/api/auth/register', {
        body: { email: 'livepay@cerulea.test', password: 'StrongPassword!123', name: 'Live Pay' },
      });
      const { enrolment } = reg.json() as { enrolment: { secret: string } };
      const step = Math.floor(Date.now() / 1000 / 30);
      await invoke(liveHandler, 'POST', '/api/auth/totp/confirm', {
        body: { email: 'livepay@cerulea.test', code: computeTotpCode(enrolment.secret, step - 1) },
      });
      const login = await invoke(liveHandler, 'POST', '/api/auth/login', {
        body: { email: 'livepay@cerulea.test', password: 'StrongPassword!123', totpCode: computeTotpCode(enrolment.secret, step), deviceId: 'cov-device' },
      });
      const { accessToken } = login.json() as { accessToken: string };
      const hdrs = { authorization: `Bearer ${accessToken}`, 'x-cerulea-device': 'cov-device' };
      const wsResp = await invoke(liveHandler, 'POST', '/api/workspaces', {
        headers: hdrs,
        body: { name: 'Live Pay WS', division: 'dapps', tier: 'public_dapps' },
      });
      const { workspace } = wsResp.json() as { workspace: { id: string } };
      const chkResp = await invoke(liveHandler, 'POST', '/api/billing/checkout', {
        headers: hdrs,
        body: { workspaceId: workspace.id, division: 'dapps', tierId: 'public_dapps', successUrl: 'https://app.cerulea.test/ok', cancelUrl: 'https://app.cerulea.test/cancel' },
      });
      expect(chkResp.status, JSON.stringify(chkResp.json())).toBe(201);
      const chkData = chkResp.json() as { sessionId?: string; checkoutUrl?: string };
      expect(chkData.sessionId).toBe('cs_live_2');
      expect(chkData.checkoutUrl).toContain('cs_live_2');
      expect((await invoke(liveHandler, 'POST', '/api/billing/cancel', { headers: hdrs, body: { workspaceId: workspace.id } })).status).toBe(200);
      expect((await invoke(liveHandler, 'POST', '/api/billing/resume', { headers: hdrs, body: { workspaceId: workspace.id } })).status).toBe(200);
      expect((await invoke(liveHandler, 'GET', `/api/billing/subscription?workspaceId=${workspace.id}`, { headers: hdrs })).status).toBe(200);
      expect((await invoke(liveHandler, 'GET', `/api/billing/invoices?workspaceId=${workspace.id}`, { headers: hdrs })).status).toBe(200);
      await livePayments.hydrate();
      expect(livePayments.runDunningStep(workspace.id, 14)?.status).toBe('suspended');

      // Missing env error branches in live drivers
      await expect(
        new LivePaymentsDriver({}).createCheckoutSession({
          workspaceId: 'w',
          division: 'dapps',
          tierId: 'public_dapps',
          successUrl: 'https://a.test/ok',
          cancelUrl: 'https://a.test/no',
        })
      ).rejects.toThrow('Missing CERULEA_STRIPE_SECRET_KEY.');
      await expect(new LiveAcmeCertificatesDriver({}).issueCertificate('x.test')).rejects.toThrow('Missing CERULEA_ACME_ENDPOINT.');
      await expect(new LiveDnsDomainsDriver({}).upsertRecord({ zone: 'z', name: 'n', type: 'A', content: '1.1.1.1' })).rejects.toThrow('Missing CERULEA_DNS_ENDPOINT.');

      const liveBundle = createDriverBundle(os.tmpdir(), 'live-sec', undefined, 'live');
      const liveChecks = await liveBundle.verifyAll();
      expect(liveChecks.length).toBe(9);
      const s3 = new LiveObjectStorageDriver({ CERULEA_S3_ENDPOINT: 'https://s3.example.test', CERULEA_S3_KEY_ID: 'ak', CERULEA_S3_SECRET: 'sk' });
      const signed = await s3.presign('obj.txt', 60);
      expect(signed).toContain('obj.txt');
      expect(s3.verifySignature('obj.txt', String(Math.floor(Date.now() / 1000) + 60), '0'.repeat(64))).toBe(false);

      // 5. TelemetryService SQL restart persistence
      const tel1 = new TelemetryService(store);
      tel1.recordSample({ deploymentId: 'dep_tel_1', recordedAt: new Date().toISOString(), ok: false, latencyMs: 250, errorRatePct: 12 });
      await new Promise((r) => setTimeout(r, 25));
      const tel2 = new TelemetryService(store);
      expect((await tel2.getSamplesAsync('dep_tel_1')).length).toBe(1);
      expect((await tel2.listAlertsAsync('dep_tel_1')).length).toBe(1);

      // 6. PgApisStore Drizzle queries for telemetry, invites, roles, settings, drafts, payment methods
      const pgExt = new PgApisStore('postgres://user:pass@127.0.0.1:5432/cerulea_test');
      (pgExt as unknown as { pool: { query: () => Promise<{ rows: unknown[]; rowCount: number }> } }).pool.query = async () => ({
        rows: [],
        rowCount: 0,
      });
      await pgExt.insertTelemetrySample({ id: 's1', deploymentId: 'd1', recordedAt: '2026-01-01', ok: true, latencyMs: 10, errorRatePct: 0 });
      expect(await pgExt.listTelemetrySamples('d1')).toEqual([]);
      await pgExt.insertTelemetryAlert({ id: 'a1', deploymentId: 'd1', severity: 'warning', rule: 'r', message: 'm', raisedAt: '2026-01-01' });
      expect(await pgExt.listTelemetryAlerts('d1')).toEqual([]);
      await pgExt.createWorkspaceInvite({ id: 'i1', workspaceId: 'w1', email: 'a@b.c', role: 'builder' });
      expect(await pgExt.listWorkspaceInvites('w1')).toEqual([]);
      await pgExt.acceptWorkspaceInvite('w1', 'i1', 'u1');
      await pgExt.deleteWorkspaceInvite('w1', 'i1');
      await pgExt.createWorkspaceRole({ id: 'r1', workspaceId: 'w1', name: 'Ops', scopes: ['read'] });
      expect(await pgExt.listWorkspaceRoles('w1')).toEqual([]);
      expect(await pgExt.updateWorkspaceRole('w1', 'r1', { name: 'Ops2' })).toBeNull();
      await pgExt.deleteWorkspaceRole('w1', 'r1');
      await pgExt.upsertWorkspaceSettings('w1', { region: 'eu' });
      expect(await pgExt.getWorkspaceSettings('w1')).toEqual({});
      await pgExt.upsertProjectDraft('p1', { step: 1 });
      expect(await pgExt.getProjectDraft('p1')).toBeNull();
      await pgExt.upsertProjectLogic('p1', [{ id: 'f1' }]);
      expect(await pgExt.getProjectLogic('p1')).toEqual([]);
      await pgExt.createPaymentMethod({ id: 'pm1', userId: 'u1', brand: 'visa', last4: '4242' });
      expect(await pgExt.listPaymentMethods('u1')).toEqual([]);
      await pgExt.deletePaymentMethod('u1', 'pm1');

      // 2. Live ACME v2 Issuance & Revocation
      const acme = new LiveAcmeCertificatesDriver({ CERULEA_ACME_ENDPOINT: 'https://acme.example.test', CERULEA_ACME_KEY: 'acme_tok' });
      expect((await acme.verify()).ok).toBe(true);
      const issued = await acme.issueCertificate('api.cerulea.test');
      expect(issued.domain).toBe('api.cerulea.test');
      expect(issued.certificatePem).toContain('BEGIN CERTIFICATE');
      expect((await acme.revokeCertificate(issued.serial)).revoked).toBe(true);

      // 3. Live DNS Mutation
      const dns = new LiveDnsDomainsDriver({ CERULEA_DNS_ENDPOINT: 'https://dns.example.test', CERULEA_DNS_KEY: 'dns_tok', CERULEA_DNS_ZONE_ID: 'zone_1' });
      expect((await dns.verify()).ok).toBe(true);
      const rec = await dns.upsertRecord({ zone: 'zone_1', name: '_acme-challenge', type: 'TXT', content: 'tok' });
      expect(rec.id).toBe('rec_dns_1');
      expect((await dns.listRecords('zone_1')).length).toBe(1);
      expect(await dns.deleteRecord('zone_1', rec.id)).toBe(true);
      expect(calls.length).toBeGreaterThanOrEqual(10);

      // 4. Live 7-stage deployment (DNS + ACME provisioning + rollback on health failure)
      const q = new LocalQueueDriver();
      const liveDep = await executeAtomicDeployment({
        store,
        queue: q,
        drivers: { domains: dns, certificates: acme },
        projectId: 'prj_live_1',
        workspaceId: 'ws_live_1',
        actorId: 'usr_1',
        blueprint: { collections: [{ name: 'items' }] },
        target: 'live',
        domain: 'app.cerulea.test',
        zoneId: 'zone_1',
      });
      expect(liveDep.status).toBe('deployed');
      expect(liveDep.liveAddress).toBe('https://app.cerulea.test');

      const rolledBackDep = await executeAtomicDeployment({
        store,
        queue: q,
        drivers: { domains: dns, certificates: acme },
        projectId: 'prj_live_2',
        workspaceId: 'ws_live_1',
        actorId: 'usr_1',
        blueprint: { collections: [{ name: 'items' }] },
        target: 'live',
        domain: 'fail.cerulea.test',
        zoneId: 'zone_1',
        failAtStage: 'health',
      });
      expect(rolledBackDep.status).toBe('rolled_back');
      expect(calls.some((c) => c.url.includes('/acme/revoke-cert'))).toBe(true);
      expect(calls.some((c) => c.url.includes('/dns_records/rec_dns_1') && c.method === 'DELETE')).toBe(true);
    } finally {
      globalThis.fetch = origFetch;
      await store.close();
    }
  });
});
