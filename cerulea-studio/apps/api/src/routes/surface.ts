import crypto from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { and, desc, eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { deployments, moduleEvents, surfaceRecords } from '../db/schema';
import { compileCanonicalBlueprint } from '../lib/blueprintCompiler';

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
  // ── Register a compiled deployment onto the live generated surface ─────────
  app.post('/v1/surface/deployments', async (req, reply) => {
    const body = (req.body ?? {}) as {
      deploymentId?: string;
      projectId?: string;
      blueprint?: Record<string, any>;
      substrate?: 'native' | 'wasm' | 'evm';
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
        manifestJson: JSON.stringify(compiled.deploymentManifest),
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
          manifestJson: JSON.stringify(compiled.deploymentManifest),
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
      const recordKey = String(body.key ?? data[pkField] ?? crypto.randomUUID()).trim();
      if (!recordKey) return reply.status(400).send({ error: 'Record key could not be derived.' });

      const actor = String(body.actor ?? req.headers['x-cerulea-actor'] ?? role);
      const now = Date.now();
      const recordHash = computeRecordHash(deploymentId, collection, recordKey, data);

      await db
        .insert(surfaceRecords)
        .values({
          deploymentId,
          collection,
          recordKey,
          recordHash,
          dataJson: JSON.stringify(data),
          actor,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [surfaceRecords.deploymentId, surfaceRecords.collection, surfaceRecords.recordKey],
          set: { recordHash, dataJson: JSON.stringify(data), actor, updatedAt: now },
        });

      await db.insert(moduleEvents).values({
        projectId: dep.projectId,
        moduleId: `surface:${collection}`,
        action: 'insert',
        actor,
        payloadJson: JSON.stringify({ deploymentId, collection, recordKey, recordHash }),
        createdAt: now,
      });

      return reply.status(201).send({ ok: true, collection, key: recordKey, recordHash, data });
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
      const actor = String(body.actor ?? req.headers['x-cerulea-actor'] ?? role);
      const now = Date.now();
      const recordHash = computeRecordHash(deploymentId, collection, key, data);

      const updated = await db
        .update(surfaceRecords)
        .set({ recordHash, dataJson: JSON.stringify(data), actor, updatedAt: now })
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
        payloadJson: JSON.stringify({ deploymentId, collection, recordKey: key, recordHash }),
        createdAt: now,
      });

      return { ok: true, collection, key, recordHash, data };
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
};

export default surfaceRoute;
