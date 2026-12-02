import { NextRequest } from 'next/server';
import {
  authenticatePublicRequest,
  deriveActionsFromSchema,
  findDeploymentProject,
  jsonCors,
  optionsResponse,
  recordApiRequest,
} from '@/lib/public-api';
import { runCeruleaBridge } from '@/lib/chain-bridge';

export const dynamic = 'force-dynamic';

export async function OPTIONS() {
  return optionsResponse();
}

export async function POST(
  req: NextRequest,
  context: {
    params: Promise<{ deploymentId: string; action: string }> | { deploymentId: string; action: string };
  }
) {
  const startedAt = Date.now();
  const auth = await authenticatePublicRequest(req, 'write');
  if (!auth.ok) return jsonCors({ ok: false, error: auth.error }, auth.status);

  const { deploymentId, action } = await Promise.resolve(context.params);
  const match = await findDeploymentProject(auth.userId, deploymentId, auth.projectId);
  if (!match) {
    await recordApiRequest({
      apiKeyId: auth.apiKeyId,
      userId: auth.userId,
      projectId: auth.projectId,
      deploymentId,
      method: 'POST',
      endpoint: `/actions/${action}`,
      statusCode: 404,
      startedAt,
    });
    return jsonCors({ ok: false, error: 'Deployment not found for this API key.' }, 404);
  }

  const bpDepId = match.blueprint?.deploymentId || deploymentId;
  const body = await req.json().catch(() => ({}));
  const argsObj =
    body?.args && typeof body.args === 'object'
      ? body.args
      : body && typeof body === 'object'
        ? body
        : {};

  const actions =
    Array.isArray(match.blueprint?.actions) && match.blueprint.actions.length > 0
      ? match.blueprint.actions
      : deriveActionsFromSchema(match.schema);
  const actionMeta = actions.find((a: any) => a?.id === action);
  const paramTypes: Record<string, string> = {};
  if (Array.isArray(actionMeta?.parameters)) {
    for (const p of actionMeta.parameters) {
      if (p?.name && p?.kind) paramTypes[p.name] = String(p.kind);
    }
  }

  try {
    const rpcUrl = process.env.CERULEA_NODE_RPC_URL || 'http://127.0.0.1:9944';
    const { parsed } = await runCeruleaBridge(
      [
        'execute-action',
        '--rpc',
        rpcUrl,
        '--deployment',
        bpDepId,
        '--action',
        action,
        '--args',
        JSON.stringify(argsObj),
        '--types',
        JSON.stringify(paramTypes),
      ],
      60_000
    );
    await recordApiRequest({
      apiKeyId: auth.apiKeyId,
      userId: auth.userId,
      projectId: match.project.id,
      deploymentId: bpDepId,
      method: 'POST',
      endpoint: `/actions/${action}`,
      statusCode: 200,
      startedAt,
    });
    return jsonCors({
      ok: true,
      deploymentId: bpDepId,
      action,
      ...parsed,
    });
  } catch (err: any) {
    await recordApiRequest({
      apiKeyId: auth.apiKeyId,
      userId: auth.userId,
      projectId: match.project.id,
      deploymentId: bpDepId,
      method: 'POST',
      endpoint: `/actions/${action}`,
      statusCode: 500,
      startedAt,
    });
    return jsonCors(
      { ok: false, error: err?.stderr || err?.message || 'Action execution failed' },
      500
    );
  }
}
