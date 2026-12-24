import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import type { ApisStore } from '../db/store.js';
import { ApiError } from '../errors.js';
import {
  buildBlueprintContribution,
  executeModuleAction,
  filterModules,
  getModuleById,
  getModuleSummary,
  resolveModuleClosure,
  validateModuleParameters,
} from '../modules/index.js';

export const MODULE_ROUTE_MANIFEST = [
  { method: 'GET', path: '/api/modules', auth: 'public', summary: 'List Studio catalogue modules with filters' },
  { method: 'GET', path: '/api/modules/summary', auth: 'public', summary: 'Summarize module counts by domain and backend status' },
  { method: 'POST', path: '/api/modules/resolve', auth: 'public', summary: 'Resolve dependency closure and detect cycles' },
  { method: 'POST', path: '/api/modules/contribution', auth: 'public', summary: 'Build Blueprint collection and action contribution' },
  { method: 'GET', path: '/api/modules/:moduleId', auth: 'public', summary: 'Read full module definition, schema, presets, and actions' },
  { method: 'POST', path: '/api/modules/:moduleId/validate', auth: 'public', summary: 'Validate parameters against a module schema' },
  { method: 'POST', path: '/api/modules/:moduleId/actions/:action', auth: 'session', summary: 'Execute a stateful backend module action' },
] as const;

export interface ModuleRouteContext {
  store: ApisStore;
}

export interface ModuleRouteHelpers {
  sendJson: (res: ServerResponse, status: number, body: unknown) => void;
  readJsonBody: (req: IncomingMessage) => Promise<unknown>;
  parseBody: <T>(schema: z.ZodType<T>, raw: unknown) => T;
  requireSession: (req: IncomingMessage, ctx: any, networkGroup: string) => Promise<{ sub: string; isOperator?: boolean }>;
  networkGroup: string;
}

export async function handleModuleRoutes(
  method: string,
  pathname: string,
  url: URL,
  req: IncomingMessage,
  res: ServerResponse,
  ctx: ModuleRouteContext,
  helpers: ModuleRouteHelpers,
): Promise<boolean> {
  if (!pathname.startsWith('/api/modules')) return false;

  if (method === 'GET' && pathname === '/api/modules/summary') {
    helpers.sendJson(res, 200, { ok: true, summary: getModuleSummary() });
    return true;
  }

  if (method === 'GET' && pathname === '/api/modules') {
    const modules = filterModules({
      domain: url.searchParams.get('domain') ?? undefined,
      division: url.searchParams.get('division') ?? undefined,
      projectType: url.searchParams.get('projectType') ?? undefined,
      status: url.searchParams.get('status') ?? undefined,
      q: url.searchParams.get('q') ?? undefined,
    });
    helpers.sendJson(res, 200, { ok: true, total: modules.length, modules });
    return true;
  }

  if (method === 'POST' && pathname === '/api/modules/resolve') {
    const body = helpers.parseBody(
      z.object({ moduleIds: z.array(z.string().min(1)) }),
      await helpers.readJsonBody(req),
    );
    helpers.sendJson(res, 200, { ok: true, closure: resolveModuleClosure(body.moduleIds) });
    return true;
  }

  if (method === 'POST' && pathname === '/api/modules/contribution') {
    const body = helpers.parseBody(
      z.object({ moduleIds: z.array(z.string().min(1)) }),
      await helpers.readJsonBody(req),
    );
    helpers.sendJson(res, 200, { ok: true, contribution: buildBlueprintContribution(body.moduleIds) });
    return true;
  }

  const validateMatch = pathname.match(/^\/api\/modules\/([^/]+)\/validate$/);
  if (validateMatch && method === 'POST') {
    const moduleId = decodeURIComponent(validateMatch[1]);
    const raw = await helpers.readJsonBody(req);
    const params =
      raw && typeof raw === 'object' && 'params' in (raw as Record<string, unknown>)
        ? (raw as Record<string, unknown>).params
        : raw;
    const result = validateModuleParameters(moduleId, params);
    helpers.sendJson(res, result.valid ? 200 : 422, { ok: result.valid, ...result });
    return true;
  }

  const actionMatch = pathname.match(/^\/api\/modules\/([^/]+)\/actions\/([^/]+)$/);
  if (actionMatch && method === 'POST') {
    const claims = await helpers.requireSession(req, ctx, helpers.networkGroup);
    const moduleId = decodeURIComponent(actionMatch[1]);
    const action = decodeURIComponent(actionMatch[2]);
    const body = helpers.parseBody(
      z.object({
        deploymentId: z.string().min(1),
        input: z.unknown().optional(),
      }),
      await helpers.readJsonBody(req),
    );
    const dep = await ctx.store.findDeploymentById(body.deploymentId);
    if (!dep || (!claims.isOperator && dep.actorId !== claims.sub)) {
      throw new ApiError(404, 'DEPLOYMENT_NOT_FOUND', 'Deployment not found.', 'Select an owned deployment.');
    }
    const result = await executeModuleAction(
      { store: ctx.store, deploymentId: dep.id, actorId: claims.sub },
      moduleId,
      action,
      body.input ?? {},
    );
    helpers.sendJson(res, result.ok ? 200 : 422, result);
    return true;
  }

  const getMatch = pathname.match(/^\/api\/modules\/([^/]+)$/);
  if (getMatch && method === 'GET') {
    const moduleId = decodeURIComponent(getMatch[1]);
    const mod = getModuleById(moduleId);
    if (!mod) {
      throw new ApiError(404, 'MODULE_NOT_FOUND', `Module "${moduleId}" was not found.`, 'Check /api/modules for valid module identifiers.');
    }
    const closure = resolveModuleClosure([moduleId]);
    helpers.sendJson(res, 200, { ok: true, module: mod, closure });
    return true;
  }

  return false;
}
