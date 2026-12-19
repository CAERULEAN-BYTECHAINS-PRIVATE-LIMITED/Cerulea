import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';
import { SqliteApisStore } from './db/store.js';
import { createDriverBundle } from './drivers/integrations.js';
import { LocalPaymentsDriver } from './drivers/payments.js';
import { LocalQueueDriver } from './drivers/queue.js';
import { createRequestHandler } from './routes/router.js';
import { FixedWindowRateLimiter, computeTotpCode } from './security/crypto.js';
import { LicensingService } from './services/licensing.js';
import { RelayerService } from './services/relayer.js';
import { TelemetryService } from './services/telemetry.js';

async function invokeHandler(
  handler: ReturnType<typeof createRequestHandler>,
  method: string,
  url: string,
  opts: { headers?: Record<string, string>; body?: unknown } = {},
) {
  const payload = opts.body !== undefined ? JSON.stringify(opts.body) : '';
  const reqStream = Readable.from(payload ? [Buffer.from(payload)] : []) as unknown as IncomingMessage;
  reqStream.method = method;
  reqStream.url = url;
  reqStream.headers = {
    host: '127.0.0.1:4000',
    ...Object.fromEntries(Object.entries(opts.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])),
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

describe('BLP-021 & BLP-022: Blueprint versioning, no-op skip, and stale-write refusal', () => {
  let store: SqliteApisStore;
  let queue: LocalQueueDriver;
  let handler: ReturnType<typeof createRequestHandler>;
  let authHeaders: Record<string, string>;
  let projectId: string;

  beforeEach(async () => {
    const tmpDir = path.join(os.tmpdir(), `cerulea-blp021-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    const config = loadConfig({
      CERULEA_MODE: 'local',
      CERULEA_TOKEN_SECRET: 'test-secret-0123456789',
      CERULEA_OPERATOR_ADDRESSES: 'operator@cerulea.io',
      CERULEA_LOCAL_DATA_DIR: tmpDir,
    });
    store = new SqliteApisStore(':memory:');
    await store.init();
    queue = new LocalQueueDriver();
    const drivers = createDriverBundle(tmpDir, config.tokenSecret);
    const payments = new LocalPaymentsDriver(store);
    const licensing = new LicensingService(drivers.custody, store);
    const relayer = new RelayerService(drivers.custody, store);
    const telemetry = new TelemetryService(store);
    handler = createRequestHandler({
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

    const email = 'operator@cerulea.io';
    const reg = await invokeHandler(handler, 'POST', '/api/auth/register', {
      headers: { 'Content-Type': 'application/json' },
      body: { email, password: 'StrongPassword!123', name: 'Operator' },
    });
    const { enrolment } = (await reg.json()) as { enrolment: { secret: string } };
    const step = Math.floor(Date.now() / 1000 / 30);
    await invokeHandler(handler, 'POST', '/api/auth/totp/confirm', {
      headers: { 'Content-Type': 'application/json' },
      body: { email, code: computeTotpCode(enrolment.secret, step - 1) },
    });
    const login = await invokeHandler(handler, 'POST', '/api/auth/login', {
      headers: { 'Content-Type': 'application/json' },
      body: {
        email,
        password: 'StrongPassword!123',
        totpCode: computeTotpCode(enrolment.secret, step),
        deviceId: 'dev-blp021',
      },
    });
    const { accessToken } = (await login.json()) as { accessToken: string };
    authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
      'X-Cerulea-Device': 'dev-blp021',
    };

    const wsRes = await invokeHandler(handler, 'POST', '/api/workspaces', {
      headers: authHeaders,
      body: { name: 'Audit Workspace', division: 'enterprise' },
    });
    const { workspace } = (await wsRes.json()) as { workspace: { id: string } };

    const projRes = await invokeHandler(handler, 'POST', '/api/projects', {
      headers: authHeaders,
      body: {
        workspaceId: workspace.id,
        name: 'Registry',
        slug: 'registry-blp021',
        division: 'enterprise',
        projectType: 'blockchain',
      },
    });
    const { project } = (await projRes.json()) as { project: { id: string } };
    projectId = project.id;
  });

  afterEach(async () => {
    await queue.close();
    await store.close();
  });

  it('writes a new version with content address on real change, and writes NO version on unchanged save (BLP-021)', async () => {
    const initial = await invokeHandler(handler, 'GET', `/api/projects/${projectId}/blueprint`, {
      headers: authHeaders,
    });
    const { blueprint, version: v1, contentAddress: hash1 } = (await initial.json()) as {
      blueprint: Record<string, unknown>;
      version: number;
      contentAddress: string;
    };
    expect(v1).toBe(1);
    expect(hash1).toBeTruthy();

    // Unchanged save with matching expectedVersion writes NO new version
    const noopSave = await invokeHandler(handler, 'PATCH', `/api/projects/${projectId}/blueprint`, {
      headers: authHeaders,
      body: { expectedVersion: v1, blueprint },
    });
    expect(noopSave.status).toBe(200);
    const afterNoop = (await (
      await invokeHandler(handler, 'GET', `/api/projects/${projectId}/blueprint`, { headers: authHeaders })
    ).json()) as { version: number; contentAddress: string };
    expect(afterNoop.version).toBe(1);
    expect(afterNoop.contentAddress).toBe(hash1);

    // Real change increments version and produces a new content address
    const modified = {
      ...blueprint,
      meta: { ...(blueprint.meta as Record<string, unknown>), summary: 'Updated summary for BLP-021' },
    };
    const realSave = await invokeHandler(handler, 'PATCH', `/api/projects/${projectId}/blueprint`, {
      headers: authHeaders,
      body: { expectedVersion: 1, blueprint: modified },
    });
    expect(realSave.status).toBe(200);

    const afterReal = (await (
      await invokeHandler(handler, 'GET', `/api/projects/${projectId}/blueprint`, { headers: authHeaders })
    ).json()) as { version: number; contentAddress: string };
    expect(afterReal.version).toBe(2);
    expect(afterReal.contentAddress).not.toBe(hash1);
  });

  it('refuses a stale expectedVersion with HTTP 409 and a fix sentence naming the newer version (BLP-022)', async () => {
    const initial = await invokeHandler(handler, 'GET', `/api/projects/${projectId}/blueprint`, {
      headers: authHeaders,
    });
    const { blueprint } = (await initial.json()) as { blueprint: Record<string, unknown> };

    // Advance from v1 -> v2
    const modified = {
      ...blueprint,
      meta: { ...(blueprint.meta as Record<string, unknown>), summary: 'Version 2 change' },
    };
    const saveV2 = await invokeHandler(handler, 'PATCH', `/api/projects/${projectId}/blueprint`, {
      headers: authHeaders,
      body: { expectedVersion: 1, blueprint: modified },
    });
    expect(saveV2.status).toBe(200);

    // Attempt stale write with expectedVersion: 1
    const stale = await invokeHandler(handler, 'PATCH', `/api/projects/${projectId}/blueprint`, {
      headers: authHeaders,
      body: {
        expectedVersion: 1,
        blueprint: {
          ...blueprint,
          meta: { ...(blueprint.meta as Record<string, unknown>), summary: 'Stale writer' },
        },
      },
    });
    expect(stale.status).toBe(409);
    const body = (await stale.json()) as { error?: { code?: string; message?: string; fix?: string } };
    expect(body.error?.code).toBe('STALE_BLUEPRINT_VERSION');
    expect(body.error?.fix || body.error?.message).toContain('2');
  });
});
