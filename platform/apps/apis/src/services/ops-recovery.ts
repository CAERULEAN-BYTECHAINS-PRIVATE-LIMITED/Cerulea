import crypto from 'node:crypto';
import { nanoid } from 'nanoid';
import type { ApisStore, DeploymentRow } from '../db/store.js';
import type { ObjectStorageDriver } from '../drivers/integrations.js';
import { sha256Hex } from '../security/crypto.js';
import { renderGeneratedApplicationHtml } from './app-engine.js';
import { computeDeploymentStateRoot } from './inclusion-proof.js';

/**
 * Operations Recovery, Exit Export & Version Transition Service (OPS-007, OPS-009, OPS-011).
 */

function deriveAesKey(kek: string): Buffer {
  return crypto.createHash('sha256').update(kek || 'cerulea-local-kek').digest();
}

export function encryptSnapshotPayload(plaintext: string, keyEncryptionKey: string): string {
  const key = deriveAesKey(keyEncryptionKey);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    encrypted: true,
    alg: 'aes-256-gcm',
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    ciphertext: ciphertext.toString('base64'),
  });
}

export function decryptSnapshotPayload(storedText: string, keyEncryptionKey: string): string {
  const parsed = JSON.parse(storedText) as {
    encrypted?: boolean;
    iv?: string;
    tag?: string;
    ciphertext?: string;
  };
  if (!parsed.encrypted) {
    return storedText;
  }
  const key = deriveAesKey(keyEncryptionKey);
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(parsed.iv ?? '', 'hex')
  );
  decipher.setAuthTag(Buffer.from(parsed.tag ?? '', 'hex'));
  const out = Buffer.concat([
    decipher.update(Buffer.from(parsed.ciphertext ?? '', 'base64')),
    decipher.final(),
  ]);
  return out.toString('utf8');
}

// OPS-007: Scheduled encrypted backup of chain state, history & platform DB rows
export async function runEncryptedBackupSnapshot(params: {
  store: ApisStore;
  objects: Pick<ObjectStorageDriver, 'put'>;
  deployment: DeploymentRow;
  keyEncryptionKey: string;
}): Promise<{ id: string; digest: string; encryptedAtRest: boolean; recordCount: number; createdAt: string }> {
  const records = await params.store.listDeploymentRecords(params.deployment.id, undefined, 1000, 0);
  const auditEvents = (await params.store.listAuditEvents(200)).filter(
    (e) => e.workspaceId === params.deployment.workspaceId
  );
  const stateRoot = computeDeploymentStateRoot(records);
  const payload = JSON.stringify({
    deploymentId: params.deployment.id,
    blueprintHash: params.deployment.blueprintHash,
    manifestJson: params.deployment.manifestJson,
    stateRoot,
    records,
    auditEvents,
    capturedAt: new Date().toISOString(),
  });
  const sealed = encryptSnapshotPayload(payload, params.keyEncryptionKey);
  const snapId = `snap_${nanoid(8)}`;
  const stored = await params.objects.put(
    `snapshots/${params.deployment.id}/${snapId}.json`,
    Buffer.from(sealed, 'utf8')
  );
  const meta = {
    id: snapId,
    digest: stored.digest,
    encryptedAtRest: true,
    recordCount: records.length,
    createdAt: new Date().toISOString(),
  };
  const existing =
    (await params.store.getStateJson<Array<typeof meta>>(`dep_snaps:${params.deployment.id}`)) ?? [];
  await params.store.setStateJson(`dep_snaps:${params.deployment.id}`, [...existing, meta]);
  return meta;
}

// OPS-009: Free full exit export with per-file SHA-256 digest index
export interface ExitExportBundle {
  deploymentId: string;
  exportedAt: string;
  chargeUsd: 0;
  stateRoot: string;
  files: Record<string, string>;
  digestIndex: Record<string, string>;
}

export async function buildCustomerExitExport(params: {
  store: ApisStore;
  deployment: DeploymentRow;
  blueprint: Record<string, unknown>;
  appName?: string;
}): Promise<ExitExportBundle> {
  const records = await params.store.listDeploymentRecords(params.deployment.id, undefined, 10_000, 0);
  const auditHistory = (await params.store.listAuditEvents(500)).filter(
    (e) => e.workspaceId === params.deployment.workspaceId
  );
  const stateRoot = computeDeploymentStateRoot(records);
  const rendered = renderGeneratedApplicationHtml({
    deploymentId: params.deployment.id,
    appName: params.appName ?? 'Cerulea Application',
    blueprintHash: params.deployment.blueprintHash,
    interfaceConfig: params.blueprint.interface as Record<string, unknown> | undefined,
    collections: Array.isArray(params.blueprint.collections) ? params.blueprint.collections : [],
    permissions: Array.isArray(params.blueprint.permissions) ? params.blueprint.permissions : [],
    actions: Array.isArray(params.blueprint.actions) ? params.blueprint.actions : [],
    workflows: Array.isArray(params.blueprint.workflows) ? params.blueprint.workflows : [],
    records: records.map((r) => ({
      id: r.id,
      collection: r.collection,
      recordKey: r.recordKey,
      dataJson: r.dataJson,
      createdAt: r.createdAt,
    })),
  });

  const files: Record<string, string> = {
    'data.json': JSON.stringify({ deploymentId: params.deployment.id, stateRoot, records }, null, 2),
    'history.json': JSON.stringify({ auditHistory }, null, 2),
    'blueprint.json': JSON.stringify(params.blueprint, null, 2),
    'manifest.json': params.deployment.manifestJson,
    'app/index.html': rendered.html,
    'app/i18n.json': JSON.stringify(rendered.i18nCatalogue, null, 2),
  };

  const digestIndex: Record<string, string> = {};
  for (const [name, content] of Object.entries(files)) {
    digestIndex[name] = sha256Hex(content);
  }

  return {
    deploymentId: params.deployment.id,
    exportedAt: new Date().toISOString(),
    chargeUsd: 0,
    stateRoot,
    files,
    digestIndex,
  };
}

export function verifyExitExportBundle(bundle: ExitExportBundle): { valid: boolean; mismatchedFiles: string[] } {
  const mismatchedFiles: string[] = [];
  for (const [name, content] of Object.entries(bundle.files)) {
    if (bundle.digestIndex[name] !== sha256Hex(content)) {
      mismatchedFiles.push(name);
    }
  }
  return { valid: mismatchedFiles.length === 0, mismatchedFiles };
}

// OPS-011: Platform version transition (upgrade & downgrade) on populated deployment
export interface VersionTransitionRecord {
  id: string;
  deploymentId: string;
  fromVersion: string;
  toVersion: string;
  direction: 'upgrade' | 'downgrade';
  preservedRecords: number;
  actorId: string;
  executedAt: string;
  rollbackWindowMillis?: number;
  rollbackDeadline?: string;
}

export async function runVersionTransition(params: {
  store: ApisStore;
  deployment: DeploymentRow;
  toVersion: string;
  direction: 'upgrade' | 'downgrade';
  actorId: string;
  rollbackWindowMillis?: number;
}): Promise<VersionTransitionRecord> {
  const stateKey = `dep_platform_version:${params.deployment.id}`;
  const current = (await params.store.getStateJson<{ version: string }>(stateKey))?.version ?? '1.0.0';
  const records = await params.store.listDeploymentRecords(params.deployment.id, undefined, 10_000, 0);
  const nowMs = Date.now();
  const windowMs =
    params.direction === 'upgrade' &&
    typeof params.rollbackWindowMillis === 'number' &&
    Number.isFinite(params.rollbackWindowMillis) &&
    params.rollbackWindowMillis > 0
      ? Math.floor(params.rollbackWindowMillis)
      : undefined;

  const transition: VersionTransitionRecord = {
    id: `ver_${nanoid(10)}`,
    deploymentId: params.deployment.id,
    fromVersion: current,
    toVersion: params.toVersion,
    direction: params.direction,
    preservedRecords: records.length,
    actorId: params.actorId,
    executedAt: new Date(nowMs).toISOString(),
    ...(windowMs !== undefined
      ? {
          rollbackWindowMillis: windowMs,
          rollbackDeadline: new Date(nowMs + windowMs).toISOString(),
        }
      : {}),
  };

  await params.store.setStateJson(stateKey, { version: params.toVersion, updatedAt: transition.executedAt });
  const histKey = `dep_version_history:${params.deployment.id}`;
  const history = (await params.store.getStateJson<VersionTransitionRecord[]>(histKey)) ?? [];
  await params.store.setStateJson(histKey, [transition, ...history].slice(0, 50));

  await params.store.writeAuditEvent({
    id: `aud_${nanoid(12)}`,
    actorId: params.actorId,
    workspaceId: params.deployment.workspaceId,
    projectId: params.deployment.projectId,
    action: `platform.${params.direction}`,
    outcome: 'success',
    networkAddress: 'internal',
    detailsJson: JSON.stringify(transition),
  });

  return transition;
}
