import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, desc, eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { moduleEvents, moduleStateRecords, projectModules } from '../db/schema';
import {
  getAllModules,
  getModuleById,
  getModuleSummary,
  resolveDependencyClosure,
} from '../lib/blueprint/moduleCatalogue';
import { runModuleBridge } from '../lib/schema/rustModuleBridge';

const resolveSchema = z.object({
  moduleIds: z.array(z.string().min(1)).min(1),
});

const installSchema = z.object({
  moduleIds: z.array(z.string().min(1)).min(1),
  params: z.record(z.record(z.unknown())).optional(),
  actor: z.string().min(1).optional(),
});

const recordSchema = z.object({
  collection: z.string().min(1),
  recordId: z.string().min(1),
  data: z.record(z.unknown()),
  actor: z.string().min(1).optional(),
});

export default async function modulesRoute(app: FastifyInstance): Promise<void> {
  // ── GET /v1/modules/summary ────────────────────────────────────────────────
  app.get('/v1/modules/summary', async () => {
    return { ok: true, ...getModuleSummary() };
  });

  // ── GET /v1/modules/bridge/status ──────────────────────────────────────────
  app.get('/v1/modules/bridge/status', async () => {
    const res = await runModuleBridge<Record<string, unknown>>(['summary']);
    if (!res.ok) {
      return { ok: false, bridgeConnected: false, error: res.error };
    }
    return { ok: true, bridgeConnected: true, binary: res.binary, rust: res.data };
  });

  // ── GET /v1/modules/:moduleId/rust ─────────────────────────────────────────
  app.get('/v1/modules/:moduleId/rust', async (req, reply) => {
    const { moduleId } = req.params as { moduleId: string };
    const res = await runModuleBridge<Record<string, unknown>>(['inspect', '--module', moduleId]);
    if (!res.ok) {
      return reply.code(503).send({ ok: false, error: res.error });
    }
    return res.data;
  });

  // ── GET /v1/modules ────────────────────────────────────────────────────────
  app.get('/v1/modules', async (req) => {
    const q = req.query as Record<string, string | undefined>;
    const division = q.division?.trim();
    const category = q.category?.trim();
    const rustCrate = q.crate?.trim();
    const search = q.q?.trim().toLowerCase();
    const limit = Math.min(Math.max(parseInt(q.limit ?? '100', 10) || 100, 1), 300);
    const offset = Math.max(parseInt(q.offset ?? '0', 10) || 0, 0);

    let items = getAllModules();
    if (division) items = items.filter((m) => m.division === division);
    if (category) items = items.filter((m) => m.category === category);
    if (rustCrate) items = items.filter((m) => m.rustCrate === rustCrate);
    if (search) {
      items = items.filter(
        (m) =>
          m.moduleId.toLowerCase().includes(search) ||
          m.title.toLowerCase().includes(search) ||
          m.blurb.toLowerCase().includes(search) ||
          m.category.toLowerCase().includes(search)
      );
    }

    return {
      ok: true,
      total: items.length,
      limit,
      offset,
      items: items.slice(offset, offset + limit),
    };
  });

  // ── GET /v1/modules/:moduleId ──────────────────────────────────────────────
  app.get('/v1/modules/:moduleId', async (req, reply) => {
    const { moduleId } = req.params as { moduleId: string };
    const mod = getModuleById(moduleId);
    if (!mod) {
      return reply.code(404).send({ ok: false, error: `Unknown module: ${moduleId}` });
    }
    return { ok: true, module: mod };
  });

  // ── POST /v1/modules/resolve ───────────────────────────────────────────────
  app.post('/v1/modules/resolve', async (req, reply) => {
    const parsed = resolveSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ ok: false, error: parsed.error.flatten() });
    }
    const closure = resolveDependencyClosure(parsed.data.moduleIds);
    return { ok: closure.missingIds.length === 0 && closure.cycles.length === 0, ...closure };
  });

  // ── GET /v1/projects/:projectId/modules ────────────────────────────────────
  app.get('/v1/projects/:projectId/modules', async (req) => {
    const { projectId } = req.params as { projectId: string };
    const db = getDb();
    const rows = (await db
      .select()
      .from(projectModules)
      .where(eq(projectModules.projectId, projectId))
      );

    return {
      ok: true,
      projectId,
      total: rows.length,
      items: rows.map((r) => ({
        ...r,
        params: JSON.parse(r.paramsJson),
        spec: getModuleById(r.moduleId) ?? null,
      })),
    };
  });

  // ── POST /v1/projects/:projectId/modules ───────────────────────────────────
  app.post('/v1/projects/:projectId/modules', async (req, reply) => {
    const { projectId } = req.params as { projectId: string };
    const parsed = installSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ ok: false, error: parsed.error.flatten() });
    }

    const closure = resolveDependencyClosure(parsed.data.moduleIds);
    if (closure.missingIds.length > 0) {
      return reply.code(400).send({
        ok: false,
        error: 'Unknown module IDs in request or dependency closure.',
        missingIds: closure.missingIds,
      });
    }
    if (closure.cycles.length > 0) {
      return reply.code(409).send({
        ok: false,
        error: 'Dependency cycle detected.',
        cycles: closure.cycles,
      });
    }

    const db = getDb();
    const now = Date.now();
    const actor = parsed.data.actor ?? 'studio';
    const installed: string[] = [];

    for (const moduleId of closure.ordered) {
      const spec = getModuleById(moduleId)!;
      const paramsJson = JSON.stringify(parsed.data.params?.[moduleId] ?? {});

      const existing = (await db
        .select()
        .from(projectModules)
        .where(and(eq(projectModules.projectId, projectId), eq(projectModules.moduleId, moduleId)))
        )[0];

      if (existing) {
        await db.update(projectModules)
          .set({ paramsJson, updatedAt: now })
          .where(eq(projectModules.id, existing.id))
          ;
      } else {
        await db.insert(projectModules)
          .values({
            projectId,
            moduleId,
            rustCrate: spec.rustCrate,
            division: spec.division,
            category: spec.category,
            paramsJson,
            status: 'installed',
            createdAt: now,
            updatedAt: now,
          })
          ;
      }

      await db.insert(moduleEvents)
        .values({
          projectId,
          moduleId,
          action: existing ? 'module.params.updated' : 'module.installed',
          actor,
          payloadJson: paramsJson,
          createdAt: now,
        })
        ;

      installed.push(moduleId);
    }

    return reply.code(201).send({ ok: true, projectId, installed });
  });

  // ── DELETE /v1/projects/:projectId/modules/:moduleId ───────────────────────
  app.delete('/v1/projects/:projectId/modules/:moduleId', async (req, reply) => {
    const { projectId, moduleId } = req.params as { projectId: string; moduleId: string };
    const q = req.query as { force?: string };
    const force = q.force === 'true';
    const db = getDb();

    const current = (await db
      .select()
      .from(projectModules)
      .where(eq(projectModules.projectId, projectId))
      );

    const target = current.find((r) => r.moduleId === moduleId);
    if (!target) {
      return reply.code(404).send({ ok: false, error: `Module ${moduleId} is not installed.` });
    }

    const dependants = current
      .filter((r) => r.moduleId !== moduleId)
      .filter((r) => getModuleById(r.moduleId)?.dependsOn.includes(moduleId))
      .map((r) => r.moduleId);

    if (dependants.length > 0 && !force) {
      return reply.code(409).send({
        ok: false,
        error: `Cannot remove ${moduleId}: required by installed modules.`,
        dependants,
      });
    }

    await db.delete(projectModules).where(eq(projectModules.id, target.id));
    await db.insert(moduleEvents)
      .values({
        projectId,
        moduleId,
        action: 'module.removed',
        actor: 'studio',
        payloadJson: JSON.stringify({ force }),
        createdAt: Date.now(),
      })
      ;

    return { ok: true, projectId, removed: moduleId };
  });

  // ── POST /v1/projects/:projectId/modules/:moduleId/records ─────────────────
  app.post('/v1/projects/:projectId/modules/:moduleId/records', async (req, reply) => {
    const { projectId, moduleId } = req.params as { projectId: string; moduleId: string };
    const parsed = recordSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ ok: false, error: parsed.error.flatten() });
    }
    if (!getModuleById(moduleId)) {
      return reply.code(404).send({ ok: false, error: `Unknown module: ${moduleId}` });
    }

    const db = getDb();
    const now = Date.now();
    const actor = parsed.data.actor ?? 'api';
    const dataJson = JSON.stringify(parsed.data.data);

    const existing = (await db
      .select()
      .from(moduleStateRecords)
      .where(
        and(
          eq(moduleStateRecords.projectId, projectId),
          eq(moduleStateRecords.moduleId, moduleId),
          eq(moduleStateRecords.collection, parsed.data.collection),
          eq(moduleStateRecords.recordId, parsed.data.recordId)
        )
      )
      )[0];

    if (existing) {
      await db.update(moduleStateRecords)
        .set({ dataJson, actor, updatedAt: now })
        .where(eq(moduleStateRecords.id, existing.id))
        ;
    } else {
      await db.insert(moduleStateRecords)
        .values({
          projectId,
          moduleId,
          collection: parsed.data.collection,
          recordId: parsed.data.recordId,
          dataJson,
          actor,
          createdAt: now,
          updatedAt: now,
        })
        ;
    }

    await db.insert(moduleEvents)
      .values({
        projectId,
        moduleId,
        action: existing ? 'record.updated' : 'record.created',
        actor,
        payloadJson: JSON.stringify({
          collection: parsed.data.collection,
          recordId: parsed.data.recordId,
        }),
        createdAt: now,
      })
      ;

    return reply.code(existing ? 200 : 201).send({
      ok: true,
      projectId,
      moduleId,
      collection: parsed.data.collection,
      recordId: parsed.data.recordId,
      data: parsed.data.data,
    });
  });

  // ── GET /v1/projects/:projectId/modules/:moduleId/records ──────────────────
  app.get('/v1/projects/:projectId/modules/:moduleId/records', async (req) => {
    const { projectId, moduleId } = req.params as { projectId: string; moduleId: string };
    const q = req.query as { collection?: string };
    const db = getDb();

    const rows = q.collection
      ? (await db
          .select()
          .from(moduleStateRecords)
          .where(
            and(
              eq(moduleStateRecords.projectId, projectId),
              eq(moduleStateRecords.moduleId, moduleId),
              eq(moduleStateRecords.collection, q.collection)
            )
          )
          )
      : (await db
          .select()
          .from(moduleStateRecords)
          .where(and(eq(moduleStateRecords.projectId, projectId), eq(moduleStateRecords.moduleId, moduleId)))
          );

    return {
      ok: true,
      total: rows.length,
      items: rows.map((r) => ({ ...r, data: JSON.parse(r.dataJson) })),
    };
  });

  // ── GET /v1/projects/:projectId/modules/:moduleId/events ───────────────────
  app.get('/v1/projects/:projectId/modules/:moduleId/events', async (req) => {
    const { projectId, moduleId } = req.params as { projectId: string; moduleId: string };
    const db = getDb();

    const rows = (await db
      .select()
      .from(moduleEvents)
      .where(and(eq(moduleEvents.projectId, projectId), eq(moduleEvents.moduleId, moduleId)))
      .orderBy(desc(moduleEvents.createdAt))
      );

    return {
      ok: true,
      total: rows.length,
      items: rows.map((r) => ({ ...r, payload: JSON.parse(r.payloadJson) })),
    };
  });
}
