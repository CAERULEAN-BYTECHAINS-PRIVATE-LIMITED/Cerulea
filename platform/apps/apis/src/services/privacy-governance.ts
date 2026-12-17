import crypto from 'node:crypto';
import { nanoid } from 'nanoid';
import type { ApisStore } from '../db/store.js';
import { ApiError } from '../errors.js';

type StoredDeploymentRecord = Awaited<ReturnType<ApisStore['listDeploymentRecords']>>[number];

/**
 * Cerulea Privacy & Data Subject Governance Service (GOV-001..GOV-005).
 */

export interface ConsentRecord {
  id: string;
  deploymentId: string;
  subjectId: string;
  collection: string;
  basis: string;
  scope: string[];
  grantedAt: string;
  revokedAt?: string;
}

export interface RetentionRunRecord {
  runId: string;
  deploymentId: string;
  collection: string;
  action: 'erase' | 'anonymise' | 'review' | 'move_to';
  affectedCount: number;
  executedAt: string;
  blockNumber: number;
}

export function sha256Commitment(input: string): string {
  return `0x${crypto.createHash('sha256').update(input).digest('hex')}`;
}

export function parseRetentionDays(retention: unknown): number | null {
  if (typeof retention === 'number' && Number.isFinite(retention) && retention > 0) {
    return retention;
  }
  if (typeof retention === 'string') {
    const m = retention.match(/^(\d+)\s*d/i);
    if (m) return Number(m[1]);
    const y = retention.match(/^(\d+)\s*y/i);
    if (y) return Number(y[1]) * 365;
    if (retention === 'SeveralYears') return 3650;
    if (retention === 'RecentOnly') return 90;
  }
  return null;
}

export class PrivacyGovernanceService {
  constructor(private readonly store: ApisStore) {}

  // GOV-001: Record consent basis per subject with time and scope
  async recordConsent(params: {
    deploymentId: string;
    workspaceId: string;
    subjectId: string;
    collection: string;
    basis: string;
    scope: string[];
    grantedAt?: string;
  }): Promise<ConsentRecord> {
    const record: ConsentRecord = {
      id: `cns_${nanoid(10)}`,
      deploymentId: params.deploymentId,
      subjectId: params.subjectId,
      collection: params.collection,
      basis: params.basis,
      scope: params.scope,
      grantedAt: params.grantedAt ?? new Date().toISOString(),
    };
    await this.store.setStateJson(
      `privacy:consent:${params.deploymentId}:${params.subjectId}:${params.collection}`,
      record
    );
    const indexKey = `privacy:consent_index:${params.deploymentId}:${params.subjectId}`;
    const existing = (await this.store.getStateJson<ConsentRecord[]>(indexKey)) ?? [];
    await this.store.setStateJson(indexKey, [
      record,
      ...existing.filter((r) => r.collection !== params.collection),
    ]);
    await this.store.writeAuditEvent({
      id: `aud_${nanoid(12)}`,
      actorId: params.subjectId,
      workspaceId: params.workspaceId,
      projectId: null,
      action: 'privacy.consent_recorded',
      outcome: 'success',
      networkAddress: 'internal',
      detailsJson: JSON.stringify({
        deploymentId: params.deploymentId,
        collection: params.collection,
        basis: params.basis,
        scope: params.scope,
      }),
    });
    return record;
  }

  async getConsent(
    deploymentId: string,
    subjectId: string,
    collection: string
  ): Promise<ConsentRecord | null> {
    return this.store.getStateJson<ConsentRecord>(
      `privacy:consent:${deploymentId}:${subjectId}:${collection}`
    );
  }

  // GOV-002: Enforce declared collection purpose on reads and audit denials
  async enforceReadPurpose(params: {
    deploymentId: string;
    workspaceId: string;
    actorId: string;
    collection: string;
    declaredPurpose?: string | string[];
    requestedPurpose?: string;
  }): Promise<void> {
    if (!params.declaredPurpose || !params.requestedPurpose) return;
    const allowed = Array.isArray(params.declaredPurpose)
      ? params.declaredPurpose
      : [params.declaredPurpose];
    const reqNorm = params.requestedPurpose.trim().toLowerCase();
    const matched = allowed.some((p) => p.trim().toLowerCase() === reqNorm);
    if (!matched) {
      await this.store.writeAuditEvent({
        id: `aud_${nanoid(12)}`,
        actorId: params.actorId,
        workspaceId: params.workspaceId,
        projectId: null,
        action: 'privacy.purpose_denied',
        outcome: 'refused',
        networkAddress: 'internal',
        detailsJson: JSON.stringify({
          deploymentId: params.deploymentId,
          collection: params.collection,
          requestedPurpose: params.requestedPurpose,
          declaredPurpose: allowed,
        }),
      });
      throw new ApiError(
        403,
        'PURPOSE_MISMATCH',
        `Read denied: purpose '${params.requestedPurpose}' is outside the declared purpose for collection '${params.collection}'.`,
        'Request access under the collection’s declared purpose.'
      );
    }
  }

  // GOV-003: Automatic retention expiry execution at block/time boundary
  async runRetentionSweep(params: {
    deploymentId: string;
    workspaceId: string;
    collections: Array<{ name?: string; retention?: unknown; retentionAction?: 'erase' | 'anonymise' | 'review' | 'move_to' }>;
    nowIso?: string;
    blockNumber?: number;
  }): Promise<RetentionRunRecord[]> {
    const nowMs = new Date(params.nowIso ?? new Date().toISOString()).getTime();
    const blockNumber = params.blockNumber ?? 0;
    const allRecords = await this.store.listDeploymentRecords(params.deploymentId);
    const runs: RetentionRunRecord[] = [];

    for (const col of params.collections) {
      const colName = String(col.name ?? '');
      if (!colName) continue;
      const days = parseRetentionDays(col.retention);
      if (!days) continue;
      const cutoffMs = nowMs - days * 86_400_000;
      const expired = allRecords.filter(
        (r) => r.collection === colName && new Date(r.createdAt).getTime() <= cutoffMs
      );
      if (expired.length === 0) continue;

      const action = col.retentionAction ?? 'anonymise';
      for (const rec of expired) {
        if (action === 'erase' || action === 'anonymise') {
          await this.store.insertDeploymentRecord({
            id: `rec_${nanoid(10)}`,
            deploymentId: params.deploymentId,
            collection: colName,
            recordKey: rec.recordKey,
            dataJson: JSON.stringify({ _retentionAction: action, _commitment: sha256Commitment(rec.dataJson) }),
            actorId: 'system:retention',
          });
        }
      }

      const run: RetentionRunRecord = {
        runId: `ret_${nanoid(10)}`,
        deploymentId: params.deploymentId,
        collection: colName,
        action,
        affectedCount: expired.length,
        executedAt: new Date(nowMs).toISOString(),
        blockNumber,
      };
      runs.push(run);
      await this.store.writeAuditEvent({
        id: `aud_${nanoid(12)}`,
        actorId: 'system:retention',
        workspaceId: params.workspaceId,
        projectId: null,
        action: 'privacy.retention_executed',
        outcome: 'success',
        networkAddress: 'internal',
        detailsJson: JSON.stringify(run),
      });
    }

    if (runs.length > 0) {
      const key = `privacy:retention_runs:${params.deploymentId}`;
      const existing = (await this.store.getStateJson<RetentionRunRecord[]>(key)) ?? [];
      await this.store.setStateJson(key, [...runs, ...existing].slice(0, 200));
    }
    return runs;
  }

  // GOV-004: Subject erasure preserving non-PII commitment in audit log
  async eraseSubjectData(params: {
    deploymentId: string;
    workspaceId: string;
    subjectId: string;
    actorId: string;
  }): Promise<{ erasedCount: number; commitment: string }> {
    const all = await this.store.listDeploymentRecords(params.deploymentId);
    const matching = all.filter((r) => this.recordBelongsToSubject(r, params.subjectId));
    for (const rec of matching) {
      await this.store.insertDeploymentRecord({
        id: `rec_${nanoid(10)}`,
        deploymentId: params.deploymentId,
        collection: rec.collection,
        recordKey: rec.recordKey,
        dataJson: JSON.stringify({ _erased: true, _erasedAt: new Date().toISOString() }),
        actorId: 'system:erasure',
      });
    }
    const commitment = sha256Commitment(
      `cerulea.erasure.v1:${params.deploymentId}:${params.subjectId}:${matching.length}:${new Date().toISOString()}`
    );
    await this.store.writeAuditEvent({
      id: `aud_${nanoid(12)}`,
      actorId: params.actorId,
      workspaceId: params.workspaceId,
      projectId: null,
      action: 'privacy.subject_erasure',
      outcome: 'success',
      networkAddress: 'internal',
      detailsJson: JSON.stringify({
        deploymentId: params.deploymentId,
        erasedCount: matching.length,
        commitment,
        // Intentionally zero personal content in audit record
      }),
    });
    return { erasedCount: matching.length, commitment };
  }

  // GOV-005: Structured subject export
  async exportSubjectData(params: {
    deploymentId: string;
    subjectId: string;
  }): Promise<{
    deploymentId: string;
    subjectId: string;
    exportedAt: string;
    consentRecords: ConsentRecord[];
    records: Array<{ collection: string; recordKey: string; data: unknown; createdAt: string }>;
  }> {
    const all = await this.store.listDeploymentRecords(params.deploymentId);
    const latestByKey = new Map<string, StoredDeploymentRecord>();
    for (const r of all) {
      const k = `${r.collection}::${r.recordKey}`;
      if (!latestByKey.has(k)) latestByKey.set(k, r);
    }
    const matching = Array.from(latestByKey.values()).filter((r) =>
      this.recordBelongsToSubject(r, params.subjectId)
    );
    const consentRecords =
      (await this.store.getStateJson<ConsentRecord[]>(
        `privacy:consent_index:${params.deploymentId}:${params.subjectId}`
      )) ?? [];

    return {
      deploymentId: params.deploymentId,
      subjectId: params.subjectId,
      exportedAt: new Date().toISOString(),
      consentRecords,
      records: matching.map((r) => ({
        collection: r.collection,
        recordKey: r.recordKey,
        data: JSON.parse(r.dataJson || '{}'),
        createdAt: r.createdAt,
      })),
    };
  }

  private recordBelongsToSubject(r: StoredDeploymentRecord, subjectId: string): boolean {
    if (r.actorId === subjectId || r.recordKey === subjectId) return true;
    try {
      const obj = JSON.parse(r.dataJson || '{}') as Record<string, unknown>;
      return obj.subjectId === subjectId || obj.subject === subjectId || obj.citizenId === subjectId;
    } catch {
      return false;
    }
  }
}
