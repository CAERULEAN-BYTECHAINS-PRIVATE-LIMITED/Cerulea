import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import {
  getBlueprintSchemaMetadata,
  hashBlueprint,
  validateBlueprint,
} from '../lib/blueprint/blueprintSchema';
import {
  convertTemplateToBlueprint,
  getTemplateById,
  listTemplates,
  TemplateSector,
} from '../lib/blueprint/blueprintConverter';
import { convertTemplateToCanonical120 } from '../lib/blueprint/canonicalBlueprint120';
import { getTemplateSpecById, getTemplateSpecsSummary } from '../lib/blueprint/templateSpecs';
import { compileCanonicalBlueprint, compileTemplateById } from '../lib/deployment/blueprintCompiler';

const FromTemplateBodySchema = z.object({
  templateId: z.string().min(1),
  substrate: z.enum(['blueprint_native', 'wasm', 'evm']).optional(),
  sectorOverride: z.enum(['dapp', 'enterprise', 'govt', 'shared']).optional(),
});

const blueprintsRoute: FastifyPluginAsync = async (app) => {
  app.get('/v1/blueprints/schema', async () => getBlueprintSchemaMetadata());

  app.get<{ Querystring: { sector?: string } }>('/v1/templates', async (req) => {
    const s = req.query.sector as TemplateSector | undefined;
    const allowed = new Set(['dapp', 'enterprise', 'govt', 'shared']);
    const sector = s && allowed.has(s) ? s : undefined;
    const templates = listTemplates(sector);
    return { total: templates.length, templates };
  });

  app.get('/v1/templates/specs/summary', async () => getTemplateSpecsSummary());

  app.get<{ Params: { id: string } }>('/v1/templates/:id/spec', async (req, reply) => {
    const spec = getTemplateSpecById(req.params.id);
    if (!spec) {
      return reply.status(404).send({ error: `Template spec not found: ${req.params.id}` });
    }
    return spec;
  });

  app.get<{ Params: { id: string } }>('/v1/templates/:id', async (req, reply) => {
    const tpl = getTemplateById(req.params.id);
    if (!tpl) {
      return reply.status(404).send({ error: `Template not found: ${req.params.id}` });
    }
    return tpl;
  });

  app.post('/v1/blueprints/from-template', async (req, reply) => {
    const parsed = FromTemplateBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Invalid request body',
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    try {
      const result = convertTemplateToBlueprint(parsed.data.templateId, {
        substrate: parsed.data.substrate,
        sectorOverride: parsed.data.sectorOverride,
      });
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const status = msg.startsWith('Unknown templateId') ? 404 : 422;
      return reply.status(status).send({ error: msg });
    }
  });

  app.get<{ Params: { templateId: string }; Querystring: { sector?: string } }>(
    '/v1/blueprints/canonical/:templateId',
    async (req, reply) => {
      const s = req.query.sector as TemplateSector | undefined;
      const allowed = new Set(['dapp', 'enterprise', 'govt', 'shared']);
      const sectorOverride = s && allowed.has(s) ? s : undefined;
      try {
        return convertTemplateToCanonical120(req.params.templateId, { sectorOverride });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return reply.status(msg.startsWith('Unknown templateId') ? 404 : 422).send({ error: msg });
      }
    },
  );

  app.get<{ Params: { templateId: string }; Querystring: { substrate?: string; sector?: string } }>(
    '/v1/blueprints/compile/:templateId',
    async (req, reply) => {
      const sub = req.query.substrate;
      const substrate = sub === 'wasm' || sub === 'evm' ? sub : 'native';
      const s = req.query.sector as TemplateSector | undefined;
      const allowed = new Set(['dapp', 'enterprise', 'govt', 'shared']);
      const sectorOverride = s && allowed.has(s) ? s : undefined;
      try {
        const result = compileTemplateById(req.params.templateId, { substrate, sectorOverride });
        return reply.status(result.ok ? 200 : 422).send(result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return reply.status(msg.startsWith('Unknown templateId') ? 404 : 422).send({ error: msg });
      }
    },
  );

  app.post('/v1/blueprints/compile', async (req, reply) => {
    const body = (req.body ?? {}) as {
      blueprint?: Record<string, any>;
      templateId?: string;
      substrate?: 'native' | 'wasm' | 'evm';
    };
    const substrate = body.substrate === 'wasm' || body.substrate === 'evm' ? body.substrate : 'native';
    try {
      const result = body.blueprint
        ? compileCanonicalBlueprint(body.blueprint, { substrate })
        : body.templateId
          ? compileTemplateById(body.templateId, { substrate })
          : null;
      if (!result) {
        return reply.status(400).send({ error: 'Supply either blueprint or templateId.' });
      }
      return reply.status(result.ok ? 200 : 422).send(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return reply.status(msg.startsWith('Unknown templateId') ? 404 : 422).send({ error: msg });
    }
  });

  app.post('/v1/blueprints/validate', async (req, reply) => {
    const check = validateBlueprint(req.body);
    if (!check.valid || !check.blueprint) {
      return reply.status(422).send({ valid: false, issues: check.issues });
    }
    return {
      valid: true,
      blueprintHash: hashBlueprint(check.blueprint),
      sections: 12,
      issues: [],
    };
  });
};

export default blueprintsRoute;
