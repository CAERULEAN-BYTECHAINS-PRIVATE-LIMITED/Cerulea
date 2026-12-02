import { NextRequest } from 'next/server';
import {
  authenticatePublicRequest,
  callNodeRpcServer,
  deriveActionsFromSchema,
  findDeploymentProject,
  jsonCors,
  optionsResponse,
  recordApiRequest,
} from '@/lib/public-api';
import { decodeChainBytes } from '@/lib/node-rpc-client';

export const dynamic = 'force-dynamic';

export async function OPTIONS() {
  return optionsResponse();
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ deploymentId: string }> | { deploymentId: string } }
) {
  const startedAt = Date.now();
  const auth = await authenticatePublicRequest(req, 'read');
  if (!auth.ok) return jsonCors({ ok: false, error: auth.error }, auth.status);

  const { deploymentId } = await Promise.resolve(context.params);
  const match = await findDeploymentProject(auth.userId, deploymentId, auth.projectId);
  if (!match) {
    await recordApiRequest({
      apiKeyId: auth.apiKeyId,
      userId: auth.userId,
      projectId: auth.projectId,
      deploymentId,
      method: 'GET',
      endpoint: '/schema',
      statusCode: 404,
      startedAt,
    });
    return jsonCors({ ok: false, error: 'Deployment not found for this API key.' }, 404);
  }

  const bpDepId = match.blueprint?.deploymentId || deploymentId;
  const colRes = await callNodeRpcServer<any[]>('cerulea_getCollections', [bpDepId]);
  const collections =
    colRes.ok && Array.isArray(colRes.result)
      ? colRes.result.map((c) => ({
          name: decodeChainBytes(c?.name ?? c),
          recordType: decodeChainBytes(c?.record_type),
          privacy: String(c?.privacy ?? 'Open'),
          records: Number(c?.records ?? 0),
        }))
      : Array.isArray(match.blueprint?.collections)
        ? match.blueprint.collections.map((c: string) => ({ name: c }))
        : [];

  const actions =
    Array.isArray(match.blueprint?.actions) && match.blueprint.actions.length > 0
      ? match.blueprint.actions
      : deriveActionsFromSchema(match.schema);

  await recordApiRequest({
    apiKeyId: auth.apiKeyId,
    userId: auth.userId,
    projectId: match.project.id,
    deploymentId: bpDepId,
    method: 'GET',
    endpoint: '/schema',
    statusCode: 200,
    startedAt,
  });

  return jsonCors({
    ok: true,
    deploymentId: bpDepId,
    project: {
      id: match.project.id,
      name: match.project.name,
      slug: match.project.slug,
      status: match.project.status,
    },
    collections,
    actions,
  });
}
