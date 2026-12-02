import { NextRequest } from 'next/server';
import {
  authenticatePublicRequest,
  callNodeRpcServer,
  findDeploymentProject,
  jsonCors,
  optionsResponse,
} from '@/lib/public-api';
import { decodeChainBytes, formatRootHex } from '@/lib/node-rpc-client';

export const dynamic = 'force-dynamic';

export async function OPTIONS() {
  return optionsResponse();
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ deploymentId: string }> | { deploymentId: string } }
) {
  const auth = await authenticatePublicRequest(req, 'read');
  if (!auth.ok) return jsonCors({ ok: false, error: auth.error }, auth.status);

  const { deploymentId } = await Promise.resolve(context.params);
  const match = await findDeploymentProject(auth.userId, deploymentId, auth.projectId);
  if (!match) {
    return jsonCors({ ok: false, error: 'Deployment not found for this API key.' }, 404);
  }

  const { searchParams } = new URL(req.url);
  const collection = (searchParams.get('collection') || '').trim();
  if (!collection) {
    return jsonCors({ ok: false, error: 'Query parameter "collection" is required.' }, 400);
  }

  const prefix = searchParams.get('prefix');
  const limit = Math.min(200, Math.max(1, Number(searchParams.get('limit') || 25)));
  const bpDepId = match.blueprint?.deploymentId || deploymentId;

  const recRes = await callNodeRpcServer<any[]>('cerulea_getRecords', [
    collection,
    prefix || null,
    limit,
    bpDepId,
  ]);
  if (!recRes.ok) {
    return jsonCors({ ok: false, error: recRes.error }, 502);
  }

  const records = (Array.isArray(recRes.result) ? recRes.result : []).map((r) => ({
    key: decodeChainBytes(r.key),
    value: decodeChainBytes(r.value),
    version: Number(r.version ?? 1),
    block: Number(r.changed_block ?? r.created_block ?? 0),
    root: formatRootHex(r.root),
  }));

  return jsonCors({
    ok: true,
    deploymentId: bpDepId,
    collection,
    count: records.length,
    records,
  });
}
