import crypto from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '../db/client';
import { accessKeys, moduleEvents } from '../db/schema';
import { generateRawAccessKey, verifyAccessKey } from '../lib/accessKeys';

const createKeySchema = z.object({
  ownerId: z.string().min(1),
  projectId: z.string().min(1).nullable().optional(),
  name: z.string().trim().min(1).max(80).default('Master API Key'),
  scopes: z.array(z.string().trim().min(1).max(64)).min(1).max(30).default(['*']),
  rateLimitPerMin: z.number().int().min(1).max(100_000).default(120),
  expiresInDays: z.number().int().min(1).max(3650).nullable().optional(),
});

const verifySchema = z.object({
  rawKey: z.string().min(1),
  projectId: z.string().nullable().optional(),
  requiredScope: z.string().optional(),
  collection: z.string().optional(),
});

function serializeKey(row: typeof accessKeys.$inferSelect) {
  let scopes: string[] = ['*'];
  try {
    const parsed = JSON.parse(row.scopesJson);
    if (Array.isArray(parsed)) scopes = parsed.map(String);
  } catch {
    scopes = ['*'];
  }
  return {
    id: row.id,
    projectId: row.projectId,
    ownerId: row.ownerId,
    name: row.name,
    displayName: row.name,
    keyPrefix: row.keyPrefix,
    scopes,
    isMaster: scopes.includes('*'),
    rateLimitPerMin: row.rateLimitPerMin,
    expiresAt: row.expiresAt ? new Date(row.expiresAt).toISOString() : null,
    revokedAt: row.revokedAt ? new Date(row.revokedAt).toISOString() : null,
    usageCount: row.usageCount,
    lastUsedAt: row.lastUsedAt ? new Date(row.lastUsedAt).toISOString() : null,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

const accessKeysRoute: FastifyPluginAsync = async (app) => {
  // ── GET /v1/access-keys ────────────────────────────────────────────────────
  app.get<{ Querystring: { ownerId?: string; projectId?: string; includeRevoked?: string } }>(
    '/v1/access-keys',
    async (req) => {
      const db = getDb();
      const conds = [];
      if (req.query.ownerId) conds.push(eq(accessKeys.ownerId, req.query.ownerId));
      if (req.query.projectId) conds.push(eq(accessKeys.projectId, req.query.projectId));
      if (req.query.includeRevoked !== 'true') conds.push(isNull(accessKeys.revokedAt));

      const rows = conds.length > 0
        ? (await db.select().from(accessKeys).where(and(...conds)).orderBy(desc(accessKeys.createdAt)))
        : (await db.select().from(accessKeys).orderBy(desc(accessKeys.createdAt)));

      return { ok: true, keys: rows.map(serializeKey) };
    },
  );

  // ── POST /v1/access-keys ───────────────────────────────────────────────────
  app.post('/v1/access-keys', async (req, reply) => {
    const parsed = createKeySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({
        ok: false,
        code: 'VALIDATION_ERROR',
        error: parsed.error.issues[0]?.message ?? 'Invalid access key payload.',
      });
    }

    const d = parsed.data;
    const now = Date.now();
    const expiresAt = d.expiresInDays ? now + d.expiresInDays * 86_400_000 : null;
    const id = crypto.randomUUID();
    const { rawKey, keyPrefix, keyHash } = generateRawAccessKey();

    const db = getDb();
    await db.insert(accessKeys)
      .values({
        id,
        projectId: d.projectId ?? null,
        ownerId: d.ownerId,
        name: d.name,
        keyPrefix,
        keyHash,
        scopesJson: JSON.stringify(d.scopes),
        rateLimitPerMin: d.rateLimitPerMin,
        expiresAt,
        revokedAt: null,
        usageCount: 0,
        lastUsedAt: null,
        createdAt: now,
        updatedAt: now,
      })
      ;

    await db.insert(moduleEvents)
      .values({
        projectId: d.projectId ?? 'workspace',
        moduleId: 'access-keys',
        action: 'key.created',
        actor: d.ownerId,
        payloadJson: JSON.stringify({ keyId: id, name: d.name, scopes: d.scopes, rateLimitPerMin: d.rateLimitPerMin }),
        createdAt: now,
      })
      ;

    const saved = (await db.select().from(accessKeys).where(eq(accessKeys.id, id)))[0]!;
    return reply.status(201).send({
      ok: true,
      key: {
        ...serializeKey(saved),
        fullKey: rawKey,
        maskedKey: keyPrefix,
      },
    });
  });

  // ── POST /v1/access-keys/:id/rotate (DSH-009 / API-082) ────────────────────
  app.post<{ Params: { id: string } }>('/v1/access-keys/:id/rotate', async (req, reply) => {
    const db = getDb();
    const existing = (await db.select().from(accessKeys).where(eq(accessKeys.id, req.params.id)))[0];
    if (!existing) return reply.status(404).send({ ok: false, error: 'Access key not found.' });
    if (existing.revokedAt !== null) {
      return reply.status(400).send({ ok: false, error: 'Cannot rotate a revoked key.' });
    }

    const now = Date.now();
    const { rawKey, keyPrefix, keyHash } = generateRawAccessKey();
    await db.update(accessKeys)
      .set({ keyPrefix, keyHash, updatedAt: now })
      .where(eq(accessKeys.id, existing.id))
      ;

    await db.insert(moduleEvents)
      .values({
        projectId: existing.projectId ?? 'workspace',
        moduleId: 'access-keys',
        action: 'key.rotated',
        actor: existing.ownerId,
        payloadJson: JSON.stringify({ keyId: existing.id }),
        createdAt: now,
      })
      ;

    const updated = (await db.select().from(accessKeys).where(eq(accessKeys.id, existing.id)))[0]!;
    return {
      ok: true,
      key: {
        ...serializeKey(updated),
        fullKey: rawKey,
        maskedKey: keyPrefix,
      },
    };
  });

  // ── DELETE /v1/access-keys/:id (instant revoke, API-082) ───────────────────
  app.delete<{ Params: { id: string } }>('/v1/access-keys/:id', async (req, reply) => {
    const db = getDb();
    const existing = (await db.select().from(accessKeys).where(eq(accessKeys.id, req.params.id)))[0];
    if (!existing) return reply.status(404).send({ ok: false, error: 'Access key not found.' });

    const now = Date.now();
    await db.update(accessKeys)
      .set({ revokedAt: now, updatedAt: now })
      .where(eq(accessKeys.id, existing.id))
      ;

    await db.insert(moduleEvents)
      .values({
        projectId: existing.projectId ?? 'workspace',
        moduleId: 'access-keys',
        action: 'key.revoked',
        actor: existing.ownerId,
        payloadJson: JSON.stringify({ keyId: existing.id }),
        createdAt: now,
      })
      ;

    return { ok: true, revoked: true, id: existing.id, revokedAt: new Date(now).toISOString() };
  });

  // ── POST /v1/access-keys/verify ────────────────────────────────────────────
  app.post('/v1/access-keys/verify', async (req, reply) => {
    const parsed = verifySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ ok: false, error: 'rawKey is required.' });
    }
    const res = await verifyAccessKey(parsed.data);
    return reply.status(res.status).send(res);
  });
};

export default accessKeysRoute;
