import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { nanoid } from 'nanoid';
import type { ApisStore, Division } from '../db/store.js';
import { blueprintContentAddress, sha256Hex } from '../security/crypto.js';

/**
 * Production 17-Table Migration & Studio Seeder (MIG-001..MIG-013, MIG-017).
 */

export interface ProductionExport17 {
  users: Array<{
    id: string;
    email: string;
    passwordHash: string;
    isSharedTest?: boolean;
  }>;
  profiles: Array<{
    userId: string;
    displayName: string;
    avatar: string | null;
    company: string | null;
    role: string | null;
  }>;
  workspaces: Array<{
    id: string;
    ownerId: string;
    name: string;
    slug: string;
    divisionCookie?: Division;
  }>;
  projects: Array<{
    id: string;
    workspaceId: string;
    userId: string;
    name: string;
    slug: string;
    projectType: 'dapp' | 'blockchain';
    templateId?: string;
    blueprint: Record<string, unknown>;
  }>;
  drafts: Array<{
    id: string;
    projectId: string;
    key: string;
    kind: 'integration' | 'draft';
    payload: Record<string, unknown>;
  }>;
  snapshots: Array<{
    id: string;
    projectId: string;
    label: string;
    cause: string;
    blueprint: Record<string, unknown>;
    createdAt: string;
  }>;
  threads: Array<{ id: string; projectId: string; title: string; createdAt: string }>;
  thread_messages: Array<{ id: string; threadId: string; authorId: string; body: string; createdAt: string }>;
  subscriptions: Array<{
    id: string;
    workspaceId: string;
    division: Division;
    tierId: string;
    status: string;
    cancelAtPeriodEnd: boolean;
  }>;
  subscription_addons: Array<{ id: string; subscriptionId: string; addOnId: string; quantity: number }>;
  one_time_purchases: Array<{ id: string; workspaceId: string; tierId: string; amountUsd: number; label: string }>;
  audit_logs: Array<{ id: string; actorId: string; workspaceId: string; action: string; outcome: 'success' | 'refused' | 'failed'; createdAt: string }>;
  access_keys: Array<{ id: string; workspaceId: string; name: string; secret: string; scopes: string[] }>;
  recovery_tokens: Array<{ id: string; userId: string; token: string; expiresAt: string }>;
  provisioning_logs: Array<{ id: string; projectId: string; step: string; detail: string; createdAt: string }>;
  generated_contracts: Array<{ id: string; projectId: string; name: string; source: string }>;
  plan_selections: Array<{ id: string; workspaceId: string; division: Division; tierId: string }>;
}

const SHARED_TEST_EMAILS = new Set(['test@cerulea.test', 'shared-test@cerulea.test']);

// MIG-001: Synthetic 17-table export
export function buildSyntheticProductionExport(opts: { includeAllPaths?: boolean } = {}): ProductionExport17 {
  const now = new Date().toISOString();
  const base: ProductionExport17 = {
    users: [
      { id: 'prod_usr_owner', email: 'owner@cerulea.io', passwordHash: '$2b$10$legacyBcryptHashPlaceholder0000000000000000000000' },
      ...(opts.includeAllPaths
        ? [{ id: 'prod_usr_shared', email: 'test@cerulea.test', passwordHash: '$2b$10$sharedTestPlaceholder', isSharedTest: true }]
        : []),
    ],
    profiles: [
      {
        userId: 'prod_usr_owner',
        displayName: 'Platform Owner',
        avatar: 'https://cdn.cerulea.io/avatars/owner.png',
        company: 'Caerulean ByteChains',
        role: 'Lead Architect',
      },
    ],
    workspaces: [
      { id: 'prod_ws_1', ownerId: 'prod_usr_owner', name: 'Primary Workspace', slug: 'primary-ws', divisionCookie: 'enterprise' },
    ],
    projects: [
      {
        id: 'prod_prj_ent',
        workspaceId: 'prod_ws_1',
        userId: 'prod_usr_owner',
        name: 'Enterprise Ledger',
        slug: 'enterprise-ledger',
        projectType: 'blockchain',
        templateId: 'supply-chain',
        blueprint: { schemaVersion: '1.0.0', collections: [{ name: 'shipments', personalData: false }], actions: [{ name: 'logShipment' }] },
      },
      ...(opts.includeAllPaths
        ? [
            {
              id: 'prod_prj_gov',
              workspaceId: 'prod_ws_1',
              userId: 'prod_usr_owner',
              name: 'Gov Procurement',
              slug: 'gov-procurement',
              projectType: 'blockchain' as const,
              templateId: 'govt-public-procurement',
              blueprint: { schemaVersion: '1.0.0', collections: [{ name: 'tenders', personalData: false }], actions: [{ name: 'publishTender' }] },
            },
          ]
        : []),
    ],
    drafts: opts.includeAllPaths
      ? [
          {
            id: 'drf_1',
            projectId: 'prod_prj_ent',
            key: 'erp_connector',
            kind: 'integration',
            payload: { providerId: 'sap-erp', endpoint: 'local-erp-endpoint', apiKey: 'strip-me', secret: 'strip-me' },
          },
          {
            id: 'drf_2',
            projectId: 'prod_prj_ent',
            key: 'notes',
            kind: 'draft',
            payload: { summary: 'Initial supply chain notes' },
          },
        ]
      : [],
    snapshots: opts.includeAllPaths
      ? [
          {
            id: 'snap_1',
            projectId: 'prod_prj_ent',
            label: 'v1-snapshot',
            cause: 'Pre-migration snapshot',
            blueprint: { schemaVersion: '1.0.0', collections: [{ name: 'shipments', personalData: false }], actions: [{ name: 'logShipment' }] },
            createdAt: now,
          },
        ]
      : [],
    threads: opts.includeAllPaths ? [{ id: 'thr_1', projectId: 'prod_prj_ent', title: 'Architecture Review', createdAt: now }] : [],
    thread_messages: opts.includeAllPaths
      ? [
          { id: 'msg_1', threadId: 'thr_1', authorId: 'prod_usr_owner', body: 'Initial review', createdAt: now },
          { id: 'msg_2', threadId: 'thr_1', authorId: 'prod_usr_owner', body: 'Confirmed readiness', createdAt: new Date(Date.now() + 1000).toISOString() },
        ]
      : [],
    subscriptions: [
      { id: 'sub_ent', workspaceId: 'prod_ws_1', division: 'enterprise', tierId: 'ent_core', status: 'active', cancelAtPeriodEnd: false },
      { id: 'sub_gov', workspaceId: 'prod_ws_1', division: 'govt', tierId: 'gov_sovereign', status: 'active', cancelAtPeriodEnd: true },
    ],
    subscription_addons: opts.includeAllPaths ? [{ id: 'sa_1', subscriptionId: 'sub_ent', addOnId: 'ent_seats_5', quantity: 1 }] : [],
    one_time_purchases: opts.includeAllPaths
      ? [{ id: 'otp_1', workspaceId: 'prod_ws_1', tierId: 'ent_core', amountUsd: 2400, label: 'Enterprise Core Licence' }]
      : [],
    audit_logs: opts.includeAllPaths
      ? [{ id: 'aud_prod_1', actorId: 'prod_usr_owner', workspaceId: 'prod_ws_1', action: 'workspace.created', outcome: 'success', createdAt: now }]
      : [],
    access_keys: opts.includeAllPaths
      ? [{ id: 'ak_prod_1', workspaceId: 'prod_ws_1', name: 'Prod Key', secret: 'prod-secret-never-carried', scopes: ['read'] }]
      : [],
    recovery_tokens: opts.includeAllPaths ? [{ id: 'rt_1', userId: 'prod_usr_owner', token: 'expired-soon', expiresAt: now }] : [],
    provisioning_logs: opts.includeAllPaths ? [{ id: 'pl_1', projectId: 'prod_prj_ent', step: 'provision', detail: 'Archived log', createdAt: now }] : [],
    generated_contracts: opts.includeAllPaths ? [{ id: 'gc_1', projectId: 'prod_prj_ent', name: 'Shipment.sol', source: '// archived' }] : [],
    plan_selections: opts.includeAllPaths ? [{ id: 'ps_1', workspaceId: 'prod_ws_1', division: 'enterprise', tierId: 'ent_core' }] : [],
  };
  return base;
}

function emptyExport17(): ProductionExport17 {
  return {
    users: [],
    profiles: [],
    workspaces: [],
    projects: [],
    drafts: [],
    snapshots: [],
    threads: [],
    thread_messages: [],
    subscriptions: [],
    subscription_addons: [],
    one_time_purchases: [],
    audit_logs: [],
    access_keys: [],
    recovery_tokens: [],
    provisioning_logs: [],
    generated_contracts: [],
    plan_selections: [],
  };
}

// MIG-002: Load from JSON object/file, directory of table files, or plain SQL dump
export function loadProductionExport(source: ProductionExport17 | string): ProductionExport17 {
  if (typeof source !== 'string') return source;
  const stat = fs.statSync(source);
  if (stat.isDirectory()) {
    const out = emptyExport17() as unknown as Record<string, unknown[]>;
    for (const key of Object.keys(out)) {
      const f = path.join(source, `${key}.json`);
      if (fs.existsSync(f)) {
        out[key] = JSON.parse(fs.readFileSync(f, 'utf8')) as unknown[];
      }
    }
    return out as unknown as ProductionExport17;
  }
  const raw = fs.readFileSync(source, 'utf8').trim();
  if (raw.startsWith('{')) {
    return JSON.parse(raw) as ProductionExport17;
  }
  // Plain-format SQL dump (`INSERT INTO <table> (<cols>) VALUES (<vals>);`)
  const out = emptyExport17() as unknown as Record<string, Array<Record<string, unknown>>>;
  const stmtRegex = /INSERT\s+INTO\s+([a-zA-Z0-9_]+)\s*\(([^)]+)\)\s*VALUES\s*\(([^;]+)\)\s*;/gi;
  let match: RegExpExecArray | null;
  while ((match = stmtRegex.exec(raw)) !== null) {
    const table = match[1];
    const cols = match[2].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const vals = match[3].split(',').map((v) => {
      const t = v.trim();
      if (t === 'NULL') return null;
      if (t === 'true') return true;
      if (t === 'false') return false;
      if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
      const unquoted = t.replace(/^'|'$/g, '').replace(/''/g, "'");
      if (unquoted.startsWith('{') || unquoted.startsWith('[')) {
        try { return JSON.parse(unquoted); } catch { return unquoted; }
      }
      return unquoted;
    });
    if (out[table]) {
      const row: Record<string, unknown> = {};
      cols.forEach((c, i) => { row[c] = vals[i]; });
      out[table].push(row);
    }
  }
  return out as unknown as ProductionExport17;
}

function stripCredentials(obj: Record<string, unknown>): Record<string, unknown> {
  const forbidden = new Set(['apikey', 'api_key', 'secret', 'token', 'password', 'privatekey', 'credentials']);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (forbidden.has(k.toLowerCase())) continue;
    out[k] = v && typeof v === 'object' && !Array.isArray(v) ? stripCredentials(v as Record<string, unknown>) : v;
  }
  return out;
}

function inferProjectDivision(p: ProductionExport17['projects'][number]): Division {
  if (p.templateId?.startsWith('govt-') || p.templateId?.startsWith('gov-')) return 'govt';
  return p.projectType === 'dapp' ? 'dapps' : 'enterprise';
}

export interface MigrationReport {
  runId: string;
  dryRun: boolean;
  usersImported: number;
  usersSkipped: number;
  workspacesCreated: number;
  projectsCreated: number;
  checkpointsCreated: number;
  threadsMigrated: number;
  subscriptionsMigrated: number;
  invoicesCreated: number;
  auditEventsAdded: number;
  freshKeysIssued: number;
  recoveryTokensSkipped: number;
  archivedFiles: string[];
  freshSecretsFile: string | null;
  reportFile: string | null;
}

// MIG-002..MIG-011, MIG-017: Idempotent 17-table production import
export async function runProductionImport(params: {
  store: ApisStore;
  source: ProductionExport17 | string;
  runDir: string;
  dryRun?: boolean;
}): Promise<MigrationReport> {
  const data = loadProductionExport(params.source);
  const dryRun = Boolean(params.dryRun);
  const runId = `mig_${nanoid(10)}`;
  const report: MigrationReport = {
    runId,
    dryRun,
    usersImported: 0,
    usersSkipped: 0,
    workspacesCreated: 0,
    projectsCreated: 0,
    checkpointsCreated: 0,
    threadsMigrated: 0,
    subscriptionsMigrated: 0,
    invoicesCreated: 0,
    auditEventsAdded: 0,
    freshKeysIssued: 0,
    recoveryTokensSkipped: data.recovery_tokens.length,
    archivedFiles: [],
    freshSecretsFile: null,
    reportFile: null,
  };

  // MIG-003, MIG-004: Users & profiles
  const userIdMap = new Map<string, string>();
  const profilesByUser = new Map(data.profiles.map((p) => [p.userId, p]));
  for (const u of data.users) {
    const email = u.email.trim().toLowerCase();
    if (u.isSharedTest || SHARED_TEST_EMAILS.has(email)) {
      report.usersSkipped += 1;
      continue;
    }
    const existing = await params.store.findUserByEmail(email);
    if (existing) {
      userIdMap.set(u.id, existing.id);
      report.usersSkipped += 1;
      continue;
    }
    const prof = profilesByUser.get(u.id);
    const newId = `usr_${nanoid(12)}`;
    userIdMap.set(u.id, newId);
    report.usersImported += 1;
    if (!dryRun) {
      await params.store.createUser({
        id: newId,
        email,
        passwordHash: u.passwordHash,
        name: prof?.displayName ?? email.split('@')[0],
        avatar: prof?.avatar ?? null,
        company: prof?.company ?? null,
        role: prof?.role ?? null,
        totpSecret: '',
        totpEnabled: false,
        totpLastStep: 0,
        recoveryCodesJson: '[]',
        failedAttempts: 0,
        lockedUntil: null,
        lastSignInAt: null,
      });
    }
  }

  // MIG-005, MIG-017: Split workspaces by project division
  const wsDivisionMap = new Map<string, string>();
  const firstDivisionByWs = new Map<string, Division>();
  for (const ws of data.workspaces) {
    const wsProjects = data.projects.filter((p) => p.workspaceId === ws.id);
    const divisions = Array.from(new Set(wsProjects.map(inferProjectDivision)));
    if (divisions.length === 0) divisions.push(ws.divisionCookie ?? 'enterprise');
    firstDivisionByWs.set(ws.id, divisions[0]);

    const ownerId = userIdMap.get(ws.ownerId) ?? ws.ownerId;
    const ownerWorkspaces = await params.store.listWorkspacesForUser(ownerId);
    for (let idx = 0; idx < divisions.length; idx++) {
      const div = divisions[idx];
      const slug = idx === 0 ? ws.slug : `${ws.slug}-${div}`;
      const name = idx === 0 ? ws.name : `${ws.name} (${div})`;
      const existingWs = ownerWorkspaces.find((w) => w.slug === slug);
      if (existingWs) {
        wsDivisionMap.set(`${ws.id}:${div}`, existingWs.id);
        continue;
      }
      const newWsId = `ws_${nanoid(12)}`;
      wsDivisionMap.set(`${ws.id}:${div}`, newWsId);
      report.workspacesCreated += 1;
      if (!dryRun) {
        await params.store.createWorkspace({
          id: newWsId,
          ownerId,
          name,
          slug,
          division: div,
          tier: div === 'govt' ? 'gov_sovereign' : div === 'enterprise' ? 'ent_core' : 'dapps_free',
          state: 'active',
        });
      }
    }
  }

  // MIG-006, MIG-007: Projects, drafts, snapshots, threads
  const projIdMap = new Map<string, { id: string; workspaceId: string }>();
  for (const p of data.projects) {
    const div = inferProjectDivision(p);
    const targetWsId = wsDivisionMap.get(`${p.workspaceId}:${div}`) ?? p.workspaceId;
    const ownerId = userIdMap.get(p.userId) ?? p.userId;
    const existingList = await params.store.listProjectsForUser(ownerId);
    const existing = existingList.find((ep) => ep.slug === p.slug && ep.workspaceId === targetWsId);
    if (existing) {
      projIdMap.set(p.id, { id: existing.id, workspaceId: existing.workspaceId });
      continue;
    }

    const projDrafts = data.drafts.filter((d) => d.projectId === p.id);
    const integrations = projDrafts
      .filter((d) => d.kind === 'integration')
      .map((d) => stripCredentials(d.payload));
    const draftMap: Record<string, unknown> = {};
    for (const d of projDrafts.filter((x) => x.kind === 'draft')) {
      draftMap[d.key] = stripCredentials(d.payload);
    }

    const bp = {
      ...p.blueprint,
      integrations: [
        ...(Array.isArray(p.blueprint.integrations) ? p.blueprint.integrations : []),
        ...integrations,
      ],
    };
    const bpJson = JSON.stringify(bp);
    const bpHash = blueprintContentAddress(bp);
    const newProjId = `prj_${nanoid(12)}`;
    projIdMap.set(p.id, { id: newProjId, workspaceId: targetWsId });
    report.projectsCreated += 1;

    if (!dryRun) {
      await params.store.createProjectWithCheckpoint(
        {
          id: newProjId,
          workspaceId: targetWsId,
          userId: ownerId,
          name: p.name,
          slug: p.slug,
          description: '',
          division: div,
          projectType: p.projectType,
          status: 'building',
          blueprintJson: bpJson,
          blueprintHash: bpHash,
          blueprintVersion: 1,
          buildStateJson: JSON.stringify({ drafts: draftMap }),
        },
        {
          id: `cp_${nanoid(12)}`,
          projectId: newProjId,
          contentAddress: bpHash,
          blueprintJson: bpJson,
          patchJson: '{}',
          cause: 'Production migration v1',
          authorId: ownerId,
          authorKind: 'user',
          label: 'Migrated v1',
        }
      );
      report.checkpointsCreated += 1;

      const snaps = data.snapshots.filter((s) => s.projectId === p.id);
      for (const s of snaps) {
        const sJson = JSON.stringify(s.blueprint);
        const sHash = blueprintContentAddress(s.blueprint);
        await params.store.createCheckpoint({
          id: `cp_${nanoid(12)}`,
          projectId: newProjId,
          contentAddress: sHash,
          blueprintJson: sJson,
          patchJson: '{}',
          cause: s.cause,
          authorId: ownerId,
          authorKind: 'user',
          label: s.label,
        });
        report.checkpointsCreated += 1;
      }

      const projThreads = data.threads.filter((t) => t.projectId === p.id);
      if (projThreads.length > 0) {
        const hydrated = projThreads.map((t) => ({
          id: t.id,
          projectId: newProjId,
          workspaceId: targetWsId,
          title: t.title,
          createdAt: t.createdAt,
          messages: data.thread_messages
            .filter((m) => m.threadId === t.id)
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
        }));
        await params.store.setStateJson(`migration:threads:${newProjId}`, hydrated);
        report.threadsMigrated += hydrated.length;
      }
    } else {
      report.checkpointsCreated += 1 + data.snapshots.filter((s) => s.projectId === p.id).length;
      report.threadsMigrated += data.threads.filter((t) => t.projectId === p.id).length;
    }
  }

  // MIG-008: Subscriptions, add-ons, one-time invoices, audit logs
  for (const sub of data.subscriptions) {
    const targetWsId = wsDivisionMap.get(`${sub.workspaceId}:${sub.division}`) ?? wsDivisionMap.get(`${sub.workspaceId}:${firstDivisionByWs.get(sub.workspaceId)}`) ?? sub.workspaceId;
    const existingSub = await params.store.getSubscription(targetWsId);
    if (!existingSub) {
      report.subscriptionsMigrated += 1;
      if (!dryRun) {
        const addOns = data.subscription_addons.filter((a) => a.subscriptionId === sub.id);
        await params.store.upsertSubscription({
          id: `sub_${nanoid(12)}`,
          workspaceId: targetWsId,
          division: sub.division,
          tierId: sub.tierId,
          status: sub.status,
          cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
          addOnsJson: JSON.stringify(addOns),
          dunningNoticesJson: '[]',
        });
      }
    }
  }

  for (const otp of data.one_time_purchases) {
    const seenKey = `migration:invoice:${otp.id}`;
    if (await params.store.getStateJson(seenKey)) continue;
    report.invoicesCreated += 1;
    if (!dryRun) {
      const targetWsId = wsDivisionMap.get(`${otp.workspaceId}:${firstDivisionByWs.get(otp.workspaceId)}`) ?? otp.workspaceId;
      const invId = `inv_${nanoid(10)}`;
      await params.store.insertInvoice({
        id: invId,
        workspaceId: targetWsId,
        tierId: otp.tierId,
        status: 'paid',
        totalUsd: otp.amountUsd,
        linesJson: JSON.stringify([{ description: otp.label, amountUsd: otp.amountUsd }]),
        viewAddress: `/dashboard/billing/invoices/${invId}`,
        documentAddress: `/api/billing/invoices/${invId}/document`,
      });
      await params.store.setStateJson(seenKey, true);
    }
  }

  for (const aud of data.audit_logs) {
    const seenKey = `migration:audit:${aud.id}`;
    if (await params.store.getStateJson(seenKey)) continue;
    report.auditEventsAdded += 1;
    if (!dryRun) {
      const targetWsId = wsDivisionMap.get(`${aud.workspaceId}:${firstDivisionByWs.get(aud.workspaceId)}`) ?? aud.workspaceId;
      await params.store.writeAuditEvent({
        id: `aud_${nanoid(12)}`,
        actorId: userIdMap.get(aud.actorId) ?? aud.actorId,
        workspaceId: targetWsId,
        projectId: null,
        action: aud.action,
        outcome: aud.outcome,
        networkAddress: 'migration',
        detailsJson: JSON.stringify({ migratedFromId: aud.id }),
      });
      await params.store.setStateJson(seenKey, true);
    }
  }

  // MIG-009: Fresh access keys written to run folder (never carry old secrets)
  const freshSecrets: Array<{ keyId: string; workspaceId: string; name: string; secret: string }> = [];
  for (const ak of data.access_keys) {
    const seenKey = `migration:key:${ak.id}`;
    if (await params.store.getStateJson(seenKey)) continue;
    const freshSecret = `cer_mig_${crypto.randomBytes(18).toString('hex')}`;
    const targetWsId = wsDivisionMap.get(`${ak.workspaceId}:${firstDivisionByWs.get(ak.workspaceId)}`) ?? ak.workspaceId;
    report.freshKeysIssued += 1;
    if (!dryRun) {
      const keyId = `key_${nanoid(10)}`;
      await params.store.createAccessKey({
        id: keyId,
        workspaceId: targetWsId,
        name: ak.name,
        keyHash: sha256Hex(freshSecret),
        prefix: freshSecret.slice(0, 12),
        scopesJson: JSON.stringify(ak.scopes),
        rateLimit: 120,
        expiresAt: null,
      });
      await params.store.setStateJson(seenKey, keyId);
      freshSecrets.push({ keyId, workspaceId: targetWsId, name: ak.name, secret: freshSecret });
    }
  }

  // MIG-010, MIG-011: Write archives, fresh secrets file & migration report
  if (!dryRun) {
    fs.mkdirSync(path.join(params.runDir, 'archives'), { recursive: true });
    const writeArchive = (name: string, rows: unknown[]) => {
      const p = path.join(params.runDir, 'archives', name);
      fs.writeFileSync(p, JSON.stringify(rows, null, 2));
      report.archivedFiles.push(p);
    };
    writeArchive('provisioning_logs.json', data.provisioning_logs);
    writeArchive('generated_contracts.json', data.generated_contracts);
    writeArchive('plan_selections.json', data.plan_selections);

    const secretsPath = path.join(params.runDir, 'access-keys.json');
    fs.writeFileSync(secretsPath, JSON.stringify(freshSecrets, null, 2), { mode: 0o600 });
    fs.chmodSync(secretsPath, 0o600);
    report.freshSecretsFile = secretsPath;

    const reportPath = path.join(params.runDir, 'migration-report.json');
    report.reportFile = reportPath;
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  }

  return report;
}

// MIG-012, MIG-013: Studio Seeder for AgroTrace, AquaTrace, and CBC-PRAMAAN
export interface SeedProjectSpec {
  slug: string;
  name: string;
  division: Division;
  templateId: string;
  moduleCount: number;
  entityCount: number;
  flowCount: number;
}

export async function seedStudioProjects(params: {
  store: ApisStore;
  ownerId: string;
  enterpriseWorkspaceId: string;
  govtWorkspaceId: string;
  includeMangoModule?: boolean;
}): Promise<Array<{ slug: string; projectId: string; version: number; created: boolean }>> {
  const specs: SeedProjectSpec[] = [
    { slug: 'agrotrace', name: 'AgroTrace', division: 'enterprise', templateId: 'supply-chain', moduleCount: 58, entityCount: 66, flowCount: 48 },
    { slug: 'aquatrace', name: 'AquaTrace', division: 'enterprise', templateId: 'supply-chain', moduleCount: 55, entityCount: 74, flowCount: 52 },
    { slug: 'cbc-pramaan', name: 'CBC-PRAMAAN', division: 'govt', templateId: 'govt-public-procurement', moduleCount: 63, entityCount: 63, flowCount: 69 },
  ];

  const existing = await params.store.listProjectsForUser(params.ownerId);
  const results: Array<{ slug: string; projectId: string; version: number; created: boolean }> = [];

  for (const spec of specs) {
    const modules = Array.from({ length: spec.moduleCount }, (_, i) => `${spec.slug}-mod-${i + 1}`);
    if (spec.slug === 'agrotrace' && params.includeMangoModule) {
      modules.push('agrotrace-mango-legacy');
    }
    const collections = Array.from({ length: spec.entityCount }, (_, i) => ({
      name: `${spec.slug}_entity_${i + 1}`,
      personalData: false,
    }));
    const workflows = Array.from({ length: spec.flowCount }, (_, i) => ({
      name: `${spec.slug}_flow_${i + 1}`,
      collection: collections[0].name,
      stateField: 'status',
      states: ['draft', 'active'],
      transitions: [{ from: 'draft', to: 'active' }],
    }));

    const blueprint = {
      schemaVersion: '1.0.0',
      meta: { name: spec.name, templateId: spec.templateId, modules },
      types: collections.map((c) => ({
        name: c.name,
        fields: [
          { name: 'id', kind: 'text', required: true },
          { name: 'status', kind: 'text', required: true },
          { name: 'recordedAt', kind: 'text', required: true },
        ],
      })),
      collections,
      identities:
        spec.division === 'govt'
          ? [{ role: 'officer', label: 'Officer' }, { role: 'auditor', label: 'Credentialed Auditor' }, { role: 'citizen', label: 'Citizen' }]
          : [{ role: 'admin', label: 'Administrator' }, { role: 'operator', label: 'Operator' }, { role: 'viewer', label: 'Viewer' }],
      permissions: collections.map((c) => ({
        role: spec.division === 'govt' ? 'officer' : 'operator',
        collection: c.name,
        read: true,
        create: true,
        update: true,
      })),
      rules:
        spec.division === 'govt'
          ? [{ name: 'ministry_procurement_approval', description: 'Every procurement award requires officer submission and credentialed auditor verification.' }]
          : [{ name: 'provenance_chain', description: 'Every custody transition records an immutable timestamped entry.' }],
      actions: [
        {
          name: `record_${spec.slug}_entry`,
          collection: collections[0].name,
          transactionClass: spec.division === 'govt' ? 'structural' : 'routine',
        },
      ],
      events: [{ name: `${spec.slug}_entry_recorded`, collection: collections[0].name }],
      views: [{ name: `${spec.name} Records`, collection: collections[0].name, kind: 'table' }],
      workflows,
      governance: {
        defaultThreshold: spec.division === 'govt' ? 'constitutional' : 'structural',
        auditRetentionDays: spec.division === 'govt' ? 3650 : 365,
      },
      integrations: [
        { providerId: 'local-erp', endpoint: 'local-value-erp-connector' },
      ],
    };
    const bpJson = JSON.stringify(blueprint);
    const bpHash = blueprintContentAddress(blueprint);
    const wsId = spec.division === 'govt' ? params.govtWorkspaceId : params.enterpriseWorkspaceId;
    const found = existing.find((p) => p.slug === spec.slug);

    if (found) {
      // Idempotent: no new version when unchanged
      results.push({ slug: spec.slug, projectId: found.id, version: found.blueprintVersion, created: false });
      continue;
    }

    const projectId = `prj_${nanoid(12)}`;
    await params.store.createProjectWithCheckpoint(
      {
        id: projectId,
        workspaceId: wsId,
        userId: params.ownerId,
        name: spec.name,
        slug: spec.slug,
        description: `${spec.name} seeded blueprint`,
        division: spec.division,
        projectType: 'blockchain',
        status: 'building',
        blueprintJson: bpJson,
        blueprintHash: bpHash,
        blueprintVersion: 1,
        buildStateJson: JSON.stringify({ seededModules: modules.length, seededEntities: spec.entityCount, seededFlows: spec.flowCount }),
      },
      {
        id: `cp_${nanoid(12)}`,
        projectId,
        contentAddress: bpHash,
        blueprintJson: bpJson,
        patchJson: '{}',
        cause: `Seeded ${spec.name}`,
        authorId: params.ownerId,
        authorKind: 'user',
        label: 'Seed v1',
      }
    );
    results.push({ slug: spec.slug, projectId, version: 1, created: true });
  }

  return results;
}
