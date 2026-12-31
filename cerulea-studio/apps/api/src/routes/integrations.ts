import type { FastifyPluginAsync } from 'fastify';
import { and, eq, like } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '../db/client';
import { moduleEvents, projectIntegrations, projectSecrets } from '../db/schema';
import { encryptSecret } from '../lib/secrets';
import {
  INTEGRATION_CATALOG,
  INTEGRATION_CATEGORIES,
  isSecretField,
  validateIntegrationCredentials,
} from '../lib/integrations/catalog';
import {
  dispatchIntegrationEvent,
  loadDecryptedCredentials,
  runIntegrationTest,
  verifyInboundWebhook,
} from '../lib/integrations';

const singleConfigSchema = z.object({
  enabled: z.boolean().default(false),
  environment: z.enum(['dev', 'prod']).default('dev'),
  credentials: z.record(z.string(), z.string()).default({}),
  settings: z.record(z.string(), z.unknown()).optional(),
});

const putIntegrationsSchema = z.object({
  configs: z.record(z.string(), singleConfigSchema).default({}),
  actor: z.string().min(1).optional(),
});

function secretProviderKey(integrationId: string, fieldKey: string): string {
  return `integration:${integrationId}:${fieldKey}`;
}

function parseJsonOr<T>(raw: string | undefined | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const integrationsRoute: FastifyPluginAsync = async (app) => {
  // ── GET /v1/integrations/catalog ───────────────────────────────────────────
  app.get('/v1/integrations/catalog', async () => ({
    ok: true,
    categories: INTEGRATION_CATEGORIES,
    count: Object.keys(INTEGRATION_CATALOG).length,
    catalog: Object.values(INTEGRATION_CATALOG),
  }));

  // ── GET /v1/projects/:projectId/integrations ───────────────────────────────
  app.get<{ Params: { projectId: string } }>(
    '/v1/projects/:projectId/integrations',
    async (req) => {
      const db = getDb();
      const { projectId } = req.params;

      const rows = (await db
        .select()
        .from(projectIntegrations)
        .where(eq(projectIntegrations.projectId, projectId))
        );

      const secrets = (await db
        .select({
          provider: projectSecrets.provider,
          last4: projectSecrets.last4,
          updatedAt: projectSecrets.updatedAt,
        })
        .from(projectSecrets)
        .where(and(eq(projectSecrets.projectId, projectId), like(projectSecrets.provider, 'integration:%')))
        );

      const credsByInteg: Record<string, Record<string, { configured: true; last4: string; updatedAt: number }>> = {};
      for (const s of secrets) {
        const parts = s.provider.split(':');
        if (parts.length < 3) continue;
        const integId = parts[1];
        const fieldKey = parts.slice(2).join(':');
        if (!credsByInteg[integId]) credsByInteg[integId] = {};
        credsByInteg[integId][fieldKey] = { configured: true, last4: s.last4, updatedAt: s.updatedAt };
      }

      const configs: Record<string, unknown> = {};
      for (const row of rows) {
        const saved = parseJsonOr<{ publicCredentials?: Record<string, string>; settings?: Record<string, unknown> }>(
          row.settingsJson,
          {},
        );
        configs[row.integrationId] = {
          category: row.category,
          enabled: row.enabled === 1,
          environment: row.environment,
          credentials: saved.publicCredentials ?? {},
          credentialsConfigured: credsByInteg[row.integrationId] ?? {},
          settings: saved.settings ?? {},
          updatedAt: row.updatedAt,
        };
      }

      return { ok: true, projectId, configs };
    },
  );

  // ── PUT /v1/projects/:projectId/integrations ───────────────────────────────
  app.put<{ Params: { projectId: string } }>(
    '/v1/projects/:projectId/integrations',
    async (req, reply) => {
      const { projectId } = req.params;
      const parsed = putIntegrationsSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return reply.status(400).send({
          ok: false,
          code: 'VALIDATION_ERROR',
          error: parsed.error.issues[0]?.message ?? 'Invalid integrations payload.',
          details: parsed.error.flatten(),
        });
      }

      const { configs, actor = 'studio' } = parsed.data;
      const db = getDb();
      const now = Date.now();
      const storedSecrets: string[] = [];
      const sanitizedConfigs: Record<string, unknown> = {};

      for (const [integrationId, cfg] of Object.entries(configs)) {
        const meta = INTEGRATION_CATALOG[integrationId];
        if (!meta) {
          return reply.status(400).send({
            ok: false,
            code: 'UNKNOWN_INTEGRATION',
            error: `Unknown integration '${integrationId}'.`,
          });
        }

        const formatErr = validateIntegrationCredentials(integrationId, cfg.credentials);
        if (formatErr) {
          return reply.status(400).send({
            ok: false,
            code: 'INVALID_CREDENTIAL_FORMAT',
            error: formatErr,
          });
        }

        const publicCredentials: Record<string, string> = {};
        for (const [k, rawVal] of Object.entries(cfg.credentials)) {
          const val = typeof rawVal === 'string' ? rawVal.trim() : '';
          if (isSecretField(integrationId, k)) {
            if (val.length > 0) {
              const provider = secretProviderKey(integrationId, k);
              const enc = encryptSecret(val);
              await db.insert(projectSecrets)
                .values({ projectId, provider, ...enc, updatedAt: now })
                .onConflictDoUpdate({
                  target: [projectSecrets.projectId, projectSecrets.provider],
                  set: { ...enc, updatedAt: now },
                })
                ;
              storedSecrets.push(provider);
            }
          } else {
            publicCredentials[k] = val;
          }
        }

        await db.insert(projectIntegrations)
          .values({
            projectId,
            integrationId,
            category: meta.category,
            enabled: cfg.enabled ? 1 : 0,
            environment: cfg.environment,
            settingsJson: JSON.stringify({ publicCredentials, settings: cfg.settings ?? {} }),
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [projectIntegrations.projectId, projectIntegrations.integrationId],
            set: {
              category: meta.category,
              enabled: cfg.enabled ? 1 : 0,
              environment: cfg.environment,
              settingsJson: JSON.stringify({ publicCredentials, settings: cfg.settings ?? {} }),
              updatedAt: now,
            },
          })
          ;

        sanitizedConfigs[integrationId] = {
          category: meta.category,
          enabled: cfg.enabled,
          environment: cfg.environment,
          credentials: publicCredentials,
          settings: cfg.settings ?? {},
          updatedAt: now,
        };
      }

      await db.insert(moduleEvents)
        .values({
          projectId,
          moduleId: 'integrations',
          action: 'integrations.updated',
          actor,
          payloadJson: JSON.stringify({
            updatedCount: Object.keys(configs).length,
            enabledIds: Object.entries(configs).filter(([, c]) => c.enabled).map(([id]) => id),
            storedSecretsCount: storedSecrets.length,
          }),
          createdAt: now,
        })
        ;

      return {
        ok: true,
        projectId,
        configs: sanitizedConfigs,
        storedSecrets,
        updatedAt: now,
      };
    },
  );

  // ── DELETE /v1/projects/:projectId/integrations/:integrationId ─────────────
  app.delete<{ Params: { projectId: string; integrationId: string } }>(
    '/v1/projects/:projectId/integrations/:integrationId',
    async (req) => {
      const db = getDb();
      const { projectId, integrationId } = req.params;

      await db.delete(projectIntegrations)
        .where(
          and(
            eq(projectIntegrations.projectId, projectId),
            eq(projectIntegrations.integrationId, integrationId),
          ),
        )
        ;

      await db.delete(projectSecrets)
        .where(
          and(
            eq(projectSecrets.projectId, projectId),
            like(projectSecrets.provider, `integration:${integrationId}:%`),
          ),
        )
        ;

      return { ok: true, deleted: true, integrationId };
    },
  );

  // ── POST /v1/projects/:projectId/integrations/:integrationId/test (STU-087) ─
  app.post<{
    Params: { projectId: string; integrationId: string };
    Body: { mode?: 'local' | 'live'; credentials?: Record<string, string> };
  }>(
    '/v1/projects/:projectId/integrations/:integrationId/test',
    async (req, reply) => {
      const { projectId, integrationId } = req.params;
      const body = (req.body ?? {}) as { mode?: 'local' | 'live'; credentials?: Record<string, string> };
      const result = await runIntegrationTest({
        projectId,
        integrationId,
        mode: body.mode,
        credentials: body.credentials,
      });
      return reply.status(result.ok ? 200 : 400).send(result);
    },
  );

  // ── POST /v1/projects/:projectId/integrations/:integrationId/dispatch ──────
  app.post<{
    Params: { projectId: string; integrationId: string };
    Body: { event?: string; payload?: Record<string, unknown>; mode?: 'local' | 'live' };
  }>(
    '/v1/projects/:projectId/integrations/:integrationId/dispatch',
    async (req, reply) => {
      const { projectId, integrationId } = req.params;
      const body = (req.body ?? {}) as { event?: string; payload?: Record<string, unknown>; mode?: 'local' | 'live' };
      const result = await dispatchIntegrationEvent({
        projectId,
        integrationId,
        event: body.event || 'cerulea.event',
        payload: body.payload ?? {},
        mode: body.mode,
      });
      return reply.status(result.ok ? 200 : 502).send(result);
    },
  );

  // ── POST /v1/projects/:projectId/integrations/:integrationId/inbound (API-058)
  app.post<{
    Params: { projectId: string; integrationId: string };
  }>(
    '/v1/projects/:projectId/integrations/:integrationId/inbound',
    async (req, reply) => {
      const { projectId, integrationId } = req.params;
      const loaded = await loadDecryptedCredentials(projectId, integrationId);
      const secret = loaded.credentials.webhookSecret || loaded.credentials.secret || '';
      const rawBody = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});
      const sigHeader = String(req.headers['x-cerulea-signature'] ?? '');
      const eventId = String(req.headers['x-cerulea-event-id'] ?? (req.body as any)?.id ?? '');

      const check = verifyInboundWebhook({
        rawBody,
        signatureHeader: sigHeader,
        secret,
        eventId: eventId || undefined,
      });
      if (!check.ok) {
        return reply.status(401).send({ ok: false, error: check.error });
      }
      return { ok: true, duplicate: Boolean(check.duplicate), integrationId, eventId: eventId || null };
    },
  );
};

export default integrationsRoute;
