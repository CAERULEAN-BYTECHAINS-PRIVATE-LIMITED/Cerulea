import type { FastifyPluginAsync } from 'fastify';
import { eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { moduleEvents, projectFoundations } from '../db/schema';
import { foundationSchema } from '../lib/foundation';

function parseJsonOr<T>(raw: string | undefined | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const foundationRoute: FastifyPluginAsync = async (app) => {
  app.get<{ Params: { projectId: string } }>(
    '/v1/projects/:projectId/foundation',
    async (req) => {
      const db = getDb();
      const row = (await db
        .select()
        .from(projectFoundations)
        .where(eq(projectFoundations.projectId, req.params.projectId))
        )[0];

      if (!row) {
        return { ok: true, projectId: req.params.projectId, configured: false };
      }

      return {
        ok: true,
        projectId: req.params.projectId,
        configured: true,
        name: row.name,
        description: row.description,
        division: row.division,
        projectType: row.projectType,
        visibility: row.visibility,
        targetMode: row.targetMode,
        legacyMode: row.legacyMode,
        selectedTemplateIds: parseJsonOr<string[]>(row.templatesJson, []),
        chainDetails: parseJsonOr<Record<string, unknown>>(row.chainJson, {}),
        updatedAt: row.updatedAt,
      };
    },
  );

  app.put<{ Params: { projectId: string } }>(
    '/v1/projects/:projectId/foundation',
    async (req, reply) => {
      const { projectId } = req.params;
      const parsed = foundationSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return reply.status(400).send({
          ok: false,
          code: 'VALIDATION_ERROR',
          error: parsed.error.issues[0]?.message ?? 'Invalid foundation payload.',
          details: parsed.error.flatten(),
        });
      }

      const d = parsed.data;
      const db = getDb();
      const now = Date.now();
      const actor = d.actor ?? 'studio';

      await db.insert(projectFoundations)
        .values({
          projectId,
          name: d.name,
          description: d.description,
          division: d.division,
          projectType: d.projectType,
          visibility: d.visibility,
          targetMode: d.targetMode,
          legacyMode: d.legacyMode,
          templatesJson: JSON.stringify(d.selectedTemplateIds),
          chainJson: JSON.stringify(d.chainDetails),
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: projectFoundations.projectId,
          set: {
            name: d.name,
            description: d.description,
            division: d.division,
            projectType: d.projectType,
            visibility: d.visibility,
            targetMode: d.targetMode,
            legacyMode: d.legacyMode,
            templatesJson: JSON.stringify(d.selectedTemplateIds),
            chainJson: JSON.stringify(d.chainDetails),
            updatedAt: now,
          },
        })
        ;

      await db.insert(moduleEvents)
        .values({
          projectId,
          moduleId: 'foundation',
          action: 'foundation.updated',
          actor,
          payloadJson: JSON.stringify({
            name: d.name,
            division: d.division,
            projectType: d.projectType,
            visibility: d.visibility,
            targetMode: d.targetMode,
          }),
          createdAt: now,
        })
        ;

      return { ok: true, projectId, ...d, updatedAt: now };
    },
  );
};

export default foundationRoute;
