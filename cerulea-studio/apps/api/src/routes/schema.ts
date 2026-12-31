import type { FastifyPluginAsync } from 'fastify';
import { eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { moduleEvents, projectSchemas } from '../db/schema';
import { projectSchemaPayload, summarizeSchemaStorage } from '../lib/schema/validator';

function parseJsonOr<T>(raw: string | undefined | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const schemaRoute: FastifyPluginAsync = async (app) => {
  app.get<{ Params: { projectId: string } }>(
    '/v1/projects/:projectId/schema',
    async (req) => {
      const db = getDb();
      const row = (await db
        .select()
        .from(projectSchemas)
        .where(eq(projectSchemas.projectId, req.params.projectId))
        )[0];

      if (!row) {
        return {
          ok: true,
          projectId: req.params.projectId,
          configured: false,
          entities: [],
          roles: [],
          permissions: [],
          logic: [],
          summary: summarizeSchemaStorage([]),
        };
      }

      return {
        ok: true,
        projectId: req.params.projectId,
        configured: true,
        entities: parseJsonOr(row.entitiesJson, []),
        roles: parseJsonOr(row.rolesJson, []),
        permissions: parseJsonOr(row.permissionsJson, []),
        logic: parseJsonOr(row.logicJson, []),
        summary: parseJsonOr(row.summaryJson, summarizeSchemaStorage([])),
        updatedAt: row.updatedAt,
      };
    },
  );

  app.put<{ Params: { projectId: string } }>(
    '/v1/projects/:projectId/schema',
    async (req, reply) => {
      const { projectId } = req.params;
      const parsed = projectSchemaPayload.safeParse(req.body ?? {});
      if (!parsed.success) {
        return reply.status(400).send({
          ok: false,
          code: 'VALIDATION_ERROR',
          error: parsed.error.issues[0]?.message ?? 'Invalid schema payload.',
          details: parsed.error.flatten(),
        });
      }

      const d = parsed.data;
      const summary = summarizeSchemaStorage(d.entities);
      const db = getDb();
      const now = Date.now();
      const actor = d.actor ?? 'studio';

      await db.insert(projectSchemas)
        .values({
          projectId,
          entitiesJson: JSON.stringify(d.entities),
          rolesJson: JSON.stringify(d.roles),
          permissionsJson: JSON.stringify(d.permissions),
          logicJson: JSON.stringify(d.logic),
          summaryJson: JSON.stringify(summary),
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: projectSchemas.projectId,
          set: {
            entitiesJson: JSON.stringify(d.entities),
            rolesJson: JSON.stringify(d.roles),
            permissionsJson: JSON.stringify(d.permissions),
            logicJson: JSON.stringify(d.logic),
            summaryJson: JSON.stringify(summary),
            updatedAt: now,
          },
        })
        ;

      await db.insert(moduleEvents)
        .values({
          projectId,
          moduleId: 'schema',
          action: 'schema.updated',
          actor,
          payloadJson: JSON.stringify(summary),
          createdAt: now,
        })
        ;

      return {
        ok: true,
        projectId,
        entities: d.entities,
        roles: d.roles,
        permissions: d.permissions,
        logic: d.logic,
        summary,
        updatedAt: now,
      };
    },
  );
};

export default schemaRoute;
