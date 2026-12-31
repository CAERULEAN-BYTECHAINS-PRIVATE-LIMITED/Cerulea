import crypto from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { and, desc, eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { deployments, moduleEvents, surfaceRecords } from '../db/schema';
import { compileCanonicalBlueprint } from '../lib/deployment/blueprintCompiler';
import {
  buildChainActionArgs,
  buildCollectionStorageMap,
  executeOnChainAction,
  ON_CHAIN_DB_MARKER,
  splitRecordByStorage,
  type CollectionStorageMap,
} from '../lib/schema/storageRouter';
import {
  deleteProjectDbRecord,
  inspectProjectDb,
  upsertProjectDbRecord,
} from '../lib/schema/projectDb';
import { verifyAccessKey } from '../lib/accessKeys';

function getStoredMeta(dep: { manifestJson: string }): {
  manifest: Record<string, any>;
  storageMap: CollectionStorageMap;
  chainDeploymentId: string | null;
  rpcUrl: string | null;
} {
  const manifest = JSON.parse(dep.manifestJson) as Record<string, any>;
  const storageMap = (manifest.storageMap ?? {}) as CollectionStorageMap;
  const chainDeploymentId =
    typeof manifest.chainDeploymentId === 'string' && manifest.chainDeploymentId.trim()
      ? manifest.chainDeploymentId.trim()
      : null;
  const rpcUrl =
    typeof manifest.rpcUrl === 'string' && manifest.rpcUrl.trim()
      ? manifest.rpcUrl.trim()
      : process.env.CERULEA_NODE_RPC_URL || null;
  return { manifest, storageMap, chainDeploymentId, rpcUrl };
}

function computeRecordHash(deploymentId: string, collection: string, recordKey: string, data: unknown): string {
  const canonical = JSON.stringify({ deploymentId, collection, recordKey, data });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function hasCapability(
  blueprint: Record<string, any>,
  role: string,
  collection: string,
  capability: 'Read' | 'Insert' | 'Update' | 'Delete',
): boolean {
  const entries: any[] = Array.isArray(blueprint?.permissions?.entries) ? blueprint.permissions.entries : [];
  return entries.some(
    (e) => e?.role === role && e?.collection === collection && e?.capability === capability,
  );
}

function getCollectionDef(blueprint: Record<string, any>, collection: string): Record<string, any> | undefined {
  const cols: any[] = Array.isArray(blueprint?.collections) ? blueprint.collections : [];
  return cols.find((c) => c?.id === collection);
}

const surfaceRoute: FastifyPluginAsync = async (app) => {
  // ── Enforce scoped API key when supplied (`x-api-key` or `?apiKey=`, API-082) ─
  app.addHook('preHandler', async (req, reply) => {
    if (!req.url.startsWith('/v1/surface/')) return;
    const rawKey =
      (req.headers['x-api-key'] as string | undefined) ||
      ((req.query as Record<string, string | undefined>)?.apiKey);
    if (!rawKey) return;

    const params = (req.params ?? {}) as { deploymentId?: string; collection?: string };
    let projectId: string | null = null;
    if (params.deploymentId) {
      const [dep] = await getDb()
        .select({ projectId: deployments.projectId })
        .from(deployments)
        .where(eq(deployments.deploymentId, params.deploymentId))
        .limit(1);
      projectId = dep?.projectId ?? null;
    }

    const method = req.method.toUpperCase();
    const requiredScope =
      method === 'DELETE' ? 'delete' : method === 'POST' || method === 'PUT' || method === 'PATCH' ? 'write' : 'read';

    const check = await verifyAccessKey({
      rawKey,
      projectId,
      requiredScope,
      collection: params.collection,
    });
    if (!check.ok) {
      return reply.status(check.status).send({ ok: false, code: check.code, error: check.error });
    }
  });

  // ── Register a compiled deployment onto the live generated surface ─────────
  app.post('/v1/surface/deployments', async (req, reply) => {
    const body = (req.body ?? {}) as {
      deploymentId?: string;
      projectId?: string;
      blueprint?: Record<string, any>;
      substrate?: 'native' | 'wasm' | 'evm';
      chainDeploymentId?: string;
      rpcUrl?: string;
      schemaEntities?: Array<{
        name?: string;
        id?: string;
        fields?: Array<{ name?: string; storage?: string; onChain?: boolean }>;
      }>;
      fieldStorage?: Record<string, Record<string, string>>;
    };
    const deploymentId = (body.deploymentId ?? '').trim();
    const projectId = (body.projectId ?? '').trim();
    const substrate = body.substrate === 'wasm' || body.substrate === 'evm' ? body.substrate : 'native';

    if (!deploymentId || !projectId || !body.blueprint) {
      return reply.status(400).send({ error: 'deploymentId, projectId, and blueprint are required.' });
    }

    const compiled = compileCanonicalBlueprint(body.blueprint, { substrate });
    if (!compiled.ok) {
      return reply.status(422).send({
        error: 'Blueprint failed 7-stage compiler validation.',
        diagnostics: compiled.diagnostics,
      });
    }

    const storageMap = buildCollectionStorageMap({
      blueprint: body.blueprint,
      schemaEntities: body.schemaEntities ?? null,
      fieldStorage: body.fieldStorage ?? null,
    });
    const persistedManifest = {
      ...compiled.deploymentManifest,
      storageMap,
      chainDeploymentId: body.chainDeploymentId?.trim() || deploymentId,
      rpcUrl: body.rpcUrl?.trim() || process.env.CERULEA_NODE_RPC_URL || null,
    };

    const db = getDb();
    const now = Date.now();
    await db
      .insert(deployments)
      .values({
        deploymentId,
        projectId,
        blueprintHash: compiled.blueprintHash,
        manifestHash: compiled.manifestHash,
        blueprintJson: JSON.stringify(body.blueprint),
        manifestJson: JSON.stringify(persistedManifest),
        substrate,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: deployments.deploymentId,
        set: {
          blueprintHash: compiled.blueprintHash,
          manifestHash: compiled.manifestHash,
          blueprintJson: JSON.stringify(body.blueprint),
          manifestJson: JSON.stringify(persistedManifest),
          substrate,
          status: 'active',
          updatedAt: now,
        },
      });

    return reply.status(201).send({
      ok: true,
      deploymentId,
      projectId,
      blueprintHash: compiled.blueprintHash,
      manifestHash: compiled.manifestHash,
      collections: compiled.deploymentManifest.collections,
      endpointCount: compiled.deploymentManifest.endpointCount,
      surfaceBasePath: `/v1/surface/${deploymentId}`,
      storageMap,
      onChainMarker: ON_CHAIN_DB_MARKER,
    });
  });

  // ── Describe deployed surface (API-081) ────────────────────────────────────
  app.get<{ Params: { deploymentId: string } }>('/v1/surface/:deploymentId', async (req, reply) => {
    const db = getDb();
    const [dep] = await db
      .select()
      .from(deployments)
      .where(eq(deployments.deploymentId, req.params.deploymentId))
      .limit(1);
    if (!dep) {
      return reply.status(404).send({ error: `Deployment not found: ${req.params.deploymentId}` });
    }
    const manifest = JSON.parse(dep.manifestJson);
    return {
      ok: true,
      deploymentId: dep.deploymentId,
      projectId: dep.projectId,
      blueprintHash: dep.blueprintHash,
      manifestHash: dep.manifestHash,
      substrate: dep.substrate,
      status: dep.status,
      manifest,
    };
  });

  // ── Inspect per-collection field storage routing map ──────────────────────
  app.get<{ Params: { deploymentId: string } }>('/v1/surface/:deploymentId/storage', async (req, reply) => {
    const db = getDb();
    const [dep] = await db
      .select()
      .from(deployments)
      .where(eq(deployments.deploymentId, req.params.deploymentId))
      .limit(1);
    if (!dep) {
      return reply.status(404).send({ error: `Deployment not found: ${req.params.deploymentId}` });
    }
    const { storageMap, chainDeploymentId, rpcUrl } = getStoredMeta(dep);
    return {
      ok: true,
      deploymentId: dep.deploymentId,
      chainDeploymentId,
      rpcUrl,
      onChainMarker: ON_CHAIN_DB_MARKER,
      storageMap,
    };
  });

  // ── List collection records with pagination & field filters (API-075) ──────
  app.get<{
    Params: { deploymentId: string; collection: string };
    Querystring: Record<string, string | undefined>;
  }>('/v1/surface/:deploymentId/collections/:collection', async (req, reply) => {
    const { deploymentId, collection } = req.params;
    const db = getDb();
    const [dep] = await db
      .select()
      .from(deployments)
      .where(eq(deployments.deploymentId, deploymentId))
      .limit(1);
    if (!dep) return reply.status(404).send({ error: `Deployment not found: ${deploymentId}` });

    const bp = JSON.parse(dep.blueprintJson);
    if (!getCollectionDef(bp, collection)) {
      return reply.status(404).send({ error: `Collection '${collection}' does not exist in deployment.` });
    }
    const role = (req.headers['x-cerulea-role'] as string | undefined) || bp?.identities?.roles?.[0]?.id;
    if (!role || !hasCapability(bp, role, collection, 'Read')) {
      return reply.status(403).send({ error: `Role '${role ?? 'none'}' lacks Read capability on '${collection}'.` });
    }

    const limit = Math.min(Math.max(parseInt(req.query.limit ?? '50', 10) || 50, 1), 200);
    const offset = Math.max(parseInt(req.query.offset ?? '0', 10) || 0, 0);

    const rows = await db
      .select()
      .from(surfaceRecords)
      .where(and(eq(surfaceRecords.deploymentId, deploymentId), eq(surfaceRecords.collection, collection)))
      .orderBy(desc(surfaceRecords.updatedAt));

    const filterEntries = Object.entries(req.query).filter(([k, v]) => k !== 'limit' && k !== 'offset' && v !== undefined);
    const parsed = rows
      .map((r) => ({
        key: r.recordKey,
        recordHash: r.recordHash,
        data: JSON.parse(r.dataJson) as Record<string, unknown>,
        actor: r.actor,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      }))
      .filter((item) => filterEntries.every(([k, v]) => String(item.data[k] ?? '') === v));

    return {
      ok: true,
      collection,
      total: parsed.length,
      limit,
      offset,
      items: parsed.slice(offset, offset + limit),
    };
  });

  // ── Get single record ──────────────────────────────────────────────────────
  app.get<{ Params: { deploymentId: string; collection: string; key: string } }>(
    '/v1/surface/:deploymentId/collections/:collection/:key',
    async (req, reply) => {
      const { deploymentId, collection, key } = req.params;
      const db = getDb();
      const [dep] = await db.select().from(deployments).where(eq(deployments.deploymentId, deploymentId)).limit(1);
      if (!dep) return reply.status(404).send({ error: `Deployment not found: ${deploymentId}` });

      const bp = JSON.parse(dep.blueprintJson);
      if (!getCollectionDef(bp, collection)) {
        return reply.status(404).send({ error: `Collection '${collection}' does not exist in deployment.` });
      }
      const role = (req.headers['x-cerulea-role'] as string | undefined) || bp?.identities?.roles?.[0]?.id;
      if (!role || !hasCapability(bp, role, collection, 'Read')) {
        return reply.status(403).send({ error: `Role '${role ?? 'none'}' lacks Read capability on '${collection}'.` });
      }

      const [row] = await db
        .select()
        .from(surfaceRecords)
        .where(
          and(
            eq(surfaceRecords.deploymentId, deploymentId),
            eq(surfaceRecords.collection, collection),
            eq(surfaceRecords.recordKey, key),
          ),
        )
        .limit(1);
      if (!row) return reply.status(404).send({ error: `Record '${key}' not found in '${collection}'.` });

      return {
        ok: true,
        collection,
        key: row.recordKey,
        recordHash: row.recordHash,
        data: JSON.parse(row.dataJson),
        actor: row.actor,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      };
    },
  );

  // ── Create record with permission check & audit event (API-084) ────────────
  app.post<{ Params: { deploymentId: string; collection: string } }>(
    '/v1/surface/:deploymentId/collections/:collection',
    async (req, reply) => {
      const { deploymentId, collection } = req.params;
      const db = getDb();
      const [dep] = await db.select().from(deployments).where(eq(deployments.deploymentId, deploymentId)).limit(1);
      if (!dep) return reply.status(404).send({ error: `Deployment not found: ${deploymentId}` });

      const bp = JSON.parse(dep.blueprintJson);
      const colDef = getCollectionDef(bp, collection);
      if (!colDef) return reply.status(404).send({ error: `Collection '${collection}' does not exist in deployment.` });

      const role = (req.headers['x-cerulea-role'] as string | undefined) || bp?.identities?.roles?.[0]?.id;
      if (!role || !hasCapability(bp, role, collection, 'Insert')) {
        return reply.status(403).send({ error: `Role '${role ?? 'none'}' lacks Insert capability on '${collection}'.` });
      }

      const body = (req.body ?? {}) as { key?: string; data?: Record<string, unknown>; actor?: string };
      const data = body.data ?? (req.body as Record<string, unknown>) ?? {};
      const pkField = Array.isArray(colDef.primary_key) ? colDef.primary_key[0] : 'id';
      const pkNorm = pkField.toLowerCase().replace(/[^a-z0-9]/g, '');
      const matchedPkEntry = Object.entries(data).find(
        ([k]) => k.toLowerCase().replace(/[^a-z0-9]/g, '') === pkNorm,
      );
      const recordKey = String(body.key ?? data[pkField] ?? matchedPkEntry?.[1] ?? crypto.randomUUID()).trim();
      if (!recordKey) return reply.status(400).send({ error: 'Record key could not be derived.' });

      const { storageMap, chainDeploymentId, rpcUrl } = getStoredMeta(dep);
      const split = splitRecordByStorage(data, storageMap[collection.toLowerCase()]);

      // Atomic on-chain routing: if any field is marked OnChain, submit to chain first.
      // If the chain write fails, nothing is saved to PostgreSQL.
      let onChainReceipt: {
        txHash: string;
        blockHash: string;
        blockNumber: number;
        fields: string[];
      } | null = null;
      if (split.onChainFields.length > 0) {
        if (!chainDeploymentId || !rpcUrl) {
          return reply.status(422).send({
            error: `Collection '${collection}' has on-chain fields (${split.onChainFields.join(', ')}) but deployment lacks chainDeploymentId or rpcUrl.`,
          });
        }
        const actionName = `insert_${collection}`.toLowerCase();
        const chainArgs = buildChainActionArgs({
          blueprint: bp,
          actionName,
          pkField,
          recordKey,
          onChainPayload: split.onChainPayload,
        });
        const tx = await executeOnChainAction({
          rpcUrl,
          deploymentId: chainDeploymentId,
          action: actionName,
          args: chainArgs,
        });
        if (!tx.ok) {
          return reply.status(502).send({
            error: 'On-chain transaction failed; nothing was saved locally.',
            detail: tx.error,
            onChainFields: split.onChainFields,
          });
        }
        onChainReceipt = {
          txHash: tx.txHash,
          blockHash: tx.blockHash,
          blockNumber: tx.blockNumber,
          fields: split.onChainFields,
        };
      }

      const actor = String(body.actor ?? req.headers['x-cerulea-actor'] ?? role);
      const now = Date.now();
      const recordHash = computeRecordHash(deploymentId, collection, recordKey, split.localDbPayload);

      await db
        .insert(surfaceRecords)
        .values({
          deploymentId,
          collection,
          recordKey,
          recordHash,
          dataJson: JSON.stringify(split.localDbPayload),
          actor,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [surfaceRecords.deploymentId, surfaceRecords.collection, surfaceRecords.recordKey],
          set: { recordHash, dataJson: JSON.stringify(split.localDbPayload), actor, updatedAt: now },
        });

      await db.insert(moduleEvents).values({
        projectId: dep.projectId,
        moduleId: `surface:${collection}`,
        action: 'insert',
        actor,
        payloadJson: JSON.stringify({
          deploymentId,
          collection,
          recordKey,
          recordHash,
          onChain: onChainReceipt,
        }),
        createdAt: now,
      });

      // OPS-002: mirror live record into per-project PostgreSQL collection table
      try {
        await upsertProjectDbRecord(dep.projectId, collection, recordKey, split.localDbPayload, actor);
      } catch {
        /* non-fatal mirror */
      }

      return reply.status(201).send({
        ok: true,
        collection,
        key: recordKey,
        recordHash,
        data: split.localDbPayload,
        onChain: onChainReceipt,
      });
    },
  );

  // ── Update record ──────────────────────────────────────────────────────────
  app.put<{ Params: { deploymentId: string; collection: string; key: string } }>(
    '/v1/surface/:deploymentId/collections/:collection/:key',
    async (req, reply) => {
      const { deploymentId, collection, key } = req.params;
      const db = getDb();
      const [dep] = await db.select().from(deployments).where(eq(deployments.deploymentId, deploymentId)).limit(1);
      if (!dep) return reply.status(404).send({ error: `Deployment not found: ${deploymentId}` });

      const bp = JSON.parse(dep.blueprintJson);
      if (!getCollectionDef(bp, collection)) {
        return reply.status(404).send({ error: `Collection '${collection}' does not exist in deployment.` });
      }
      const role = (req.headers['x-cerulea-role'] as string | undefined) || bp?.identities?.roles?.[0]?.id;
      if (!role || !hasCapability(bp, role, collection, 'Update')) {
        return reply.status(403).send({ error: `Role '${role ?? 'none'}' lacks Update capability on '${collection}'.` });
      }

      const body = (req.body ?? {}) as { data?: Record<string, unknown>; actor?: string };
      const data = body.data ?? (req.body as Record<string, unknown>) ?? {};
      const { storageMap, chainDeploymentId, rpcUrl } = getStoredMeta(dep);
      const split = splitRecordByStorage(data, storageMap[collection.toLowerCase()]);

      let onChainReceipt: {
        txHash: string;
        blockHash: string;
        blockNumber: number;
        fields: string[];
      } | null = null;
      if (split.onChainFields.length > 0) {
        if (!chainDeploymentId || !rpcUrl) {
          return reply.status(422).send({
            error: `Collection '${collection}' has on-chain fields (${split.onChainFields.join(', ')}) but deployment lacks chainDeploymentId or rpcUrl.`,
          });
        }
        const colDef = getCollectionDef(bp, collection);
        const pkField = Array.isArray(colDef?.primary_key) ? colDef.primary_key[0] : 'id';
        const actionName = `insert_${collection}`.toLowerCase();
        const chainArgs = buildChainActionArgs({
          blueprint: bp,
          actionName,
          pkField,
          recordKey: key,
          onChainPayload: split.onChainPayload,
        });
        const tx = await executeOnChainAction({
          rpcUrl,
          deploymentId: chainDeploymentId,
          action: actionName,
          args: chainArgs,
        });
        if (!tx.ok) {
          return reply.status(502).send({
            error: 'On-chain transaction failed; local record was not updated.',
            detail: tx.error,
            onChainFields: split.onChainFields,
          });
        }
        onChainReceipt = {
          txHash: tx.txHash,
          blockHash: tx.blockHash,
          blockNumber: tx.blockNumber,
          fields: split.onChainFields,
        };
      }

      const actor = String(body.actor ?? req.headers['x-cerulea-actor'] ?? role);
      const now = Date.now();
      const recordHash = computeRecordHash(deploymentId, collection, key, split.localDbPayload);

      const updated = await db
        .update(surfaceRecords)
        .set({ recordHash, dataJson: JSON.stringify(split.localDbPayload), actor, updatedAt: now })
        .where(
          and(
            eq(surfaceRecords.deploymentId, deploymentId),
            eq(surfaceRecords.collection, collection),
            eq(surfaceRecords.recordKey, key),
          ),
        )
        .returning();

      if (updated.length === 0) {
        return reply.status(404).send({ error: `Record '${key}' not found in '${collection}'.` });
      }

      await db.insert(moduleEvents).values({
        projectId: dep.projectId,
        moduleId: `surface:${collection}`,
        action: 'update',
        actor,
        payloadJson: JSON.stringify({
          deploymentId,
          collection,
          recordKey: key,
          recordHash,
          onChain: onChainReceipt,
        }),
        createdAt: now,
      });

      try {
        await upsertProjectDbRecord(dep.projectId, collection, key, split.localDbPayload, actor);
      } catch {
        /* non-fatal mirror */
      }

      return { ok: true, collection, key, recordHash, data: split.localDbPayload, onChain: onChainReceipt };
    },
  );

  // ── Delete record ──────────────────────────────────────────────────────────
  app.delete<{ Params: { deploymentId: string; collection: string; key: string } }>(
    '/v1/surface/:deploymentId/collections/:collection/:key',
    async (req, reply) => {
      const { deploymentId, collection, key } = req.params;
      const db = getDb();
      const [dep] = await db.select().from(deployments).where(eq(deployments.deploymentId, deploymentId)).limit(1);
      if (!dep) return reply.status(404).send({ error: `Deployment not found: ${deploymentId}` });

      const bp = JSON.parse(dep.blueprintJson);
      if (!getCollectionDef(bp, collection)) {
        return reply.status(404).send({ error: `Collection '${collection}' does not exist in deployment.` });
      }
      const role = (req.headers['x-cerulea-role'] as string | undefined) || bp?.identities?.roles?.[0]?.id;
      if (!role || !hasCapability(bp, role, collection, 'Delete')) {
        return reply.status(403).send({ error: `Role '${role ?? 'none'}' lacks Delete capability on '${collection}'.` });
      }

      const actor = String(req.headers['x-cerulea-actor'] ?? role);
      const deleted = await db
        .delete(surfaceRecords)
        .where(
          and(
            eq(surfaceRecords.deploymentId, deploymentId),
            eq(surfaceRecords.collection, collection),
            eq(surfaceRecords.recordKey, key),
          ),
        )
        .returning();

      if (deleted.length === 0) {
        return reply.status(404).send({ error: `Record '${key}' not found in '${collection}'.` });
      }

      await db.insert(moduleEvents).values({
        projectId: dep.projectId,
        moduleId: `surface:${collection}`,
        action: 'delete',
        actor,
        payloadJson: JSON.stringify({ deploymentId, collection, recordKey: key }),
        createdAt: Date.now(),
      });

      try {
        await deleteProjectDbRecord(dep.projectId, collection, key);
      } catch {
        /* non-fatal mirror */
      }

      return { ok: true, deleted: true, collection, key };
    },
  );

  // ── Verify record hash / inclusion proof (API-080) ─────────────────────────
  app.post<{ Params: { deploymentId: string } }>(
    '/v1/surface/:deploymentId/proofs/verify',
    async (req, reply) => {
      const { deploymentId } = req.params;
      const body = (req.body ?? {}) as { collection?: string; key?: string; recordHash?: string };
      if (!body.collection || !body.key || !body.recordHash) {
        return reply.status(400).send({ error: 'collection, key, and recordHash are required.' });
      }

      const db = getDb();
      const [row] = await db
        .select()
        .from(surfaceRecords)
        .where(
          and(
            eq(surfaceRecords.deploymentId, deploymentId),
            eq(surfaceRecords.collection, body.collection),
            eq(surfaceRecords.recordKey, body.key),
          ),
        )
        .limit(1);

      if (!row) {
        return reply.status(404).send({ valid: false, error: 'Record not found.' });
      }
      const recomputed = computeRecordHash(deploymentId, body.collection, body.key, JSON.parse(row.dataJson));
      const valid = recomputed === row.recordHash && body.recordHash === row.recordHash;
      return reply.status(valid ? 200 : 422).send({
        valid,
        collection: body.collection,
        key: body.key,
        expectedHash: row.recordHash,
        suppliedHash: body.recordHash,
      });
    },
  );

  // ── Inspect per-project dynamic PostgreSQL schema (OPS-002) ─────────────────
  app.get<{ Params: { projectId: string }; Querystring: { table?: string } }>(
    '/v1/projects/:projectId/db',
    async (req) => {
      const info = await inspectProjectDb(req.params.projectId, req.query.table);
      return { ok: true, projectId: req.params.projectId, ...info };
    },
  );
};

export default surfaceRoute;
