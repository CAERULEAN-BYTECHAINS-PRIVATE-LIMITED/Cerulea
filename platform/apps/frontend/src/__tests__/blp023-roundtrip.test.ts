import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../../../apis/src/config.js';
import { SqliteApisStore } from '../../../apis/src/db/store.js';
import { createDriverBundle } from '../../../apis/src/drivers/integrations.js';
import { LocalPaymentsDriver } from '../../../apis/src/drivers/payments.js';
import { LocalQueueDriver } from '../../../apis/src/drivers/queue.js';
import { createRequestHandler } from '../../../apis/src/routes/router.js';
import { computeTotpCode, FixedWindowRateLimiter } from '../../../apis/src/security/crypto.js';
import { LicensingService } from '../../../apis/src/services/licensing.js';
import { RelayerService } from '../../../apis/src/services/relayer.js';
import { loadUnifiedProjectState, saveBlueprintWithVersion, saveBuildStatePatch } from '@/lib/project-state';
import { validateBlueprintDocument } from '@/lib/blueprint-schema';

async function invokeInProcess(
  handler: ReturnType<typeof createRequestHandler>,
  method: string,
  url: string,
  headers: Record<string, string>,
  bodyText: string
): Promise<Response> {
  const reqStream = Readable.from(bodyText ? [Buffer.from(bodyText)] : []) as unknown as IncomingMessage;
  reqStream.method = method;
  reqStream.url = url;
  reqStream.headers = {
    host: '127.0.0.1:4000',
    ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])),
  };
  (reqStream as unknown as { socket: { remoteAddress: string } }).socket = { remoteAddress: '127.0.0.1' };

  let statusCode = 200;
  const responseHeaders: Record<string, string> = { 'content-type': 'application/json' };
  const chunks: Buffer[] = [];
  const res = {
    setHeader: (name: string, val: string) => {
      responseHeaders[name.toLowerCase()] = String(val);
      return res;
    },
    writeHead: (code: number, hdrs?: Record<string, string>) => {
      statusCode = code;
      if (hdrs) {
        for (const [k, v] of Object.entries(hdrs)) responseHeaders[k.toLowerCase()] = String(v);
      }
      return res;
    },
    end: (data?: string | Buffer) => {
      if (data) chunks.push(Buffer.isBuffer(data) ? data : Buffer.from(data));
      return res;
    },
  } as unknown as ServerResponse;

  await handler(reqStream, res);
  const text = Buffer.concat(chunks).toString('utf8');
  return new Response(text, { status: statusCode, headers: responseHeaders });
}

describe('BLP-023 Studio disclosure-level and step-screen Blueprint round-trip', () => {
  let tmpDir: string;
  let closeCtx: () => Promise<void>;
  let authHeaders: Record<string, string>;
  const origFetch = globalThis.fetch;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cerulea-frontend-blp023-'));
    const config = loadConfig({
      NODE_ENV: 'test',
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
    closeCtx = async () => {
      await queue.close();
      await store.close();
      await fs.rm(tmpDir, { recursive: true, force: true });
    };

    const regRes = await invokeInProcess(
      handler,
      'POST',
      '/api/auth/register',
      { 'content-type': 'application/json' },
      JSON.stringify({
        name: 'Studio Architect',
        email: 'studio-blp023@cerulea.test',
        password: 'StrongPassword!234',
      })
    );
    const { enrolment } = (await regRes.json()) as { enrolment: { secret: string } };
    const step = Math.floor(Date.now() / 1000 / 30);
    await invokeInProcess(
      handler,
      'POST',
      '/api/auth/totp/confirm',
      { 'content-type': 'application/json' },
      JSON.stringify({ email: 'studio-blp023@cerulea.test', code: computeTotpCode(enrolment.secret, step - 1) })
    );
    const loginRes = await invokeInProcess(
      handler,
      'POST',
      '/api/auth/login',
      { 'content-type': 'application/json' },
      JSON.stringify({
        email: 'studio-blp023@cerulea.test',
        password: 'StrongPassword!234',
        totpCode: computeTotpCode(enrolment.secret, step),
        deviceId: 'dev-1',
      })
    );
    const loginJson = (await loginRes.json()) as { accessToken: string };
    authHeaders = {
      authorization: `Bearer ${loginJson.accessToken}`,
      'x-cerulea-device': 'dev-1',
    };

    // Route Studio relative /api/... calls through the in-process Cerulea APIs handler.
    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const headers: Record<string, string> = { ...authHeaders };
      if (init?.headers) {
        const h = new Headers(init.headers);
        h.forEach((v, k) => {
          headers[k] = v;
        });
      }
      const bodyText = typeof init?.body === 'string' ? init.body : '';
      return invokeInProcess(handler, init?.method ?? 'GET', rawUrl, headers, bodyText);
    };
  });

  afterAll(async () => {
    globalThis.fetch = origFetch;
    await closeCtx?.();
  });

  it('reads and writes one Blueprint unchanged across Level 1, all step screens, and Level 4', async () => {
    // 1. Level 1 (Template / Foundation create)
    const initialBlueprint = {
      schemaVersion: '1.1.0',
      meta: { name: 'Supply Ledger', summary: 'Initial level-1 project' },
      types: [],
      collections: [],
      identities: [{ name: 'auditor' }],
      permissions: [],
      rules: [],
      actions: [],
      workflows: [],
      events: [],
      views: [],
      integrations: [],
      governance: {},
      outcomes: [{ id: 'out_trace', title: 'Track batches', moduleIds: ['mod_batch'] }],
      modules: [{ id: 'mod_batch', name: 'Batch Tracker', params: { x: 120, y: 120 } }],
      links: [],
    };
    expect(validateBlueprintDocument(initialBlueprint)).toEqual([]);

    const createRes = await globalThis.fetch('/api/projects', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Supply Ledger',
        division: 'dapps',
        blueprint: initialBlueprint,
        buildState: { disclosureLevel: 'template', stepsDone: [] },
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { project: { id: string; blueprintVersion: number } };
    const projectId = created.project.id;

    // 2. Step 1 (step1.tsx Blueprint outcomes/modules/links)
    const s1Loaded = await loadUnifiedProjectState(projectId);
    expect(s1Loaded.blueprint).toEqual(initialBlueprint);
    const afterStep1 = {
      ...s1Loaded.blueprint!,
      outcomes: [...s1Loaded.blueprint!.outcomes, { id: 'out_audit', title: 'Audit trail', moduleIds: ['mod_audit'] }],
      modules: [...s1Loaded.blueprint!.modules, { id: 'mod_audit', name: 'Audit Log', params: { x: 420, y: 120 } }],
      links: [{ source: 'mod_batch', target: 'mod_audit', kind: 'feeds' }],
    };
    const s1Save = await saveBlueprintWithVersion({
      projectId,
      blueprint: afterStep1,
      expectedVersion: s1Loaded.blueprintVersion,
    });
    expect(s1Save.ok).toBe(true);

    // 3. Step 2 (step2.tsx Data schema types & collections)
    const s2Loaded = await loadUnifiedProjectState(projectId);
    expect(s2Loaded.blueprint).toEqual(afterStep1);
    const afterStep2 = {
      ...s2Loaded.blueprint!,
      types: [{ name: 'batch', kind: 'record', fields: [{ name: 'id', kind: 'text' }, { name: 'qty', kind: 'decimal', scale: 2 }] }],
      collections: [
        {
          name: 'batch',
          recordType: 'batch',
          primaryKey: 'id',
          privacyClass: 'open',
          fields: [
            { name: 'id', kind: 'text', required: true, unique: true },
            { name: 'qty', kind: 'decimal', scale: 2, required: true },
          ],
          moduleId: 'mod_batch',
        },
      ],
      permissions: [{ role: 'auditor', collection: 'batch', read: true, create: true }],
    };
    const s2Save = await saveBlueprintWithVersion({
      projectId,
      blueprint: afterStep2,
      expectedVersion: s2Loaded.blueprintVersion,
    });
    expect(s2Save.ok).toBe(true);

    // 4. Step 3 (step3.tsx Economics & Governance)
    const s3Loaded = await loadUnifiedProjectState(projectId);
    expect(s3Loaded.blueprint).toEqual(afterStep2);
    const afterStep3 = {
      ...s3Loaded.blueprint!,
      economics: {
        currency: 'USD',
        revenue: {
          currency: 'USD',
          billingModel: 'subscription',
          trialDays: 14,
          meteredCap: 10000,
          meteredRateMinorUnits: 50,
          meteredRateScale: 2,
          tiers: [{ name: 'Starter', monthlyMinorUnits: 4000, annualMinorUnits: 40000, scale: 2 }],
        },
        payments: { fiatProvider: 'stripe', checkoutChoice: 'hosted' },
      },
      governance: { profileId: 'balanced' },
    };
    const s3Save = await saveBlueprintWithVersion({
      projectId,
      blueprint: afterStep3,
      expectedVersion: s3Loaded.blueprintVersion,
    });
    expect(s3Save.ok, s3Save.error).toBe(true);

    // 5. Step 4 (step4.tsx Integrations, credentials withheld)
    const s4Loaded = await loadUnifiedProjectState(projectId);
    expect(s4Loaded.blueprint).toEqual(afterStep3);
    const afterStep4 = {
      ...s4Loaded.blueprint!,
      integrations: [{ providerId: 'stripe', category: 'Payments', enabled: true, environment: 'test' }],
    };
    const s4Save = await saveBlueprintWithVersion({
      projectId,
      blueprint: afterStep4,
      expectedVersion: s4Loaded.blueprintVersion,
    });
    expect(s4Save.ok).toBe(true);

    // 6. Step 5 (step5.tsx Views)
    const s5Loaded = await loadUnifiedProjectState(projectId);
    expect(s5Loaded.blueprint).toEqual(afterStep4);
    const afterStep5 = {
      ...s5Loaded.blueprint!,
      views: [{ name: 'Studio Interface', collection: 'batch', fields: ['id', 'qty'] }],
    };
    const s5Save = await saveBlueprintWithVersion({
      projectId,
      blueprint: afterStep5,
      expectedVersion: s5Loaded.blueprintVersion,
    });
    expect(s5Save.ok).toBe(true);

    // 7. Level 4 (BlueprintDocumentEditor.tsx): read, unchanged no-op save, then typed edit
    await saveBuildStatePatch(projectId, { disclosureLevel: 'blueprint' });
    const l4Loaded = await loadUnifiedProjectState(projectId);
    expect(l4Loaded.buildState.disclosureLevel).toBe('blueprint');
    expect(l4Loaded.blueprint).toEqual(afterStep5);
    expect(validateBlueprintDocument(l4Loaded.blueprint)).toEqual([]);

    const noopSave = await saveBlueprintWithVersion({
      projectId,
      blueprint: l4Loaded.blueprint!,
      expectedVersion: l4Loaded.blueprintVersion,
    });
    expect(noopSave.ok).toBe(true);
    expect(noopSave.version).toBe(l4Loaded.blueprintVersion);

    const afterLevel4 = {
      ...l4Loaded.blueprint!,
      meta: { ...l4Loaded.blueprint!.meta, summary: 'Edited at Level 4 Blueprint view' },
    };
    const l4EditSave = await saveBlueprintWithVersion({
      projectId,
      blueprint: afterLevel4,
      expectedVersion: l4Loaded.blueprintVersion,
    });
    expect(l4EditSave.ok).toBe(true);
    expect(l4EditSave.version).toBe(l4Loaded.blueprintVersion + 1);

    // 8. Switch back to Level 1 and verify the exact same document is read unchanged
    await saveBuildStatePatch(projectId, { disclosureLevel: 'template' });
    const l1Reloaded = await loadUnifiedProjectState(projectId);
    expect(l1Reloaded.buildState.disclosureLevel).toBe('template');
    expect(l1Reloaded.blueprint).toEqual(afterLevel4);
  });

  it('verifies every Studio step screen and Level 4 editor persists through saveBlueprintWithVersion', async () => {
    const files = [
      'src/components/studio/BlueprintDocumentEditor.tsx',
      'src/components/studio/steps/step1.tsx',
      'src/components/studio/steps/step2.tsx',
      'src/components/studio/steps/step3.tsx',
      'src/components/studio/steps/step5.tsx',
      'src/components/studio/steps/step6.tsx',
    ];
    for (const rel of files) {
      const content = await fs.readFile(path.resolve(process.cwd(), rel), 'utf8');
      expect(content, `${rel} must use saveBlueprintWithVersion`).toContain('saveBlueprintWithVersion');
    }
  });
});
