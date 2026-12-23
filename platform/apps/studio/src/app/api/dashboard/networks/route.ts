import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

interface LiveNode {
  id: string;
  name?: string;
  chain?: string;
  role?: string;
  status?: string;
  version?: string;
  peers?: number;
  bestHeight?: number;
  finalizedHeight?: number;
}

export async function GET() {
  const session = await getSession();
  if (!session?.user?.id || !session?.accessToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${session.accessToken}`,
    'x-cerulea-device': session.deviceId || 'web-browser',
  };

  const [depRes, nodeRes, projRes] = await Promise.all([
    proxyToCeruleaApis<{ ok?: boolean; deployments?: Array<Record<string, unknown>> }>('/api/deployments', {
      method: 'GET',
      headers,
    }),
    proxyToCeruleaApis<{ nodes?: LiveNode[] }>('/api/explorer/nodes', {
      method: 'GET',
      headers,
    }),
    proxyToCeruleaApis<{ projects?: Array<{ id: string; name?: string; status?: string; division?: string; projectType?: string }> }>('/api/projects', {
      method: 'GET',
      headers,
    }),
  ]);

  if (!depRes.proxied && !nodeRes.proxied) {
    return NextResponse.json(
      { error: depRes.error || nodeRes.error || 'Cerulea APIs unreachable', networks: [] },
      { status: depRes.status || 503 }
    );
  }

  const networks: Array<Record<string, unknown>> = [];

  const nodes = Array.isArray(nodeRes.data?.nodes) ? nodeRes.data.nodes : [];
  if (nodes.length > 0) {
    const primary = nodes[0];
    networks.push({
      id: primary.chain || primary.id,
      name: primary.chain || primary.name || primary.id,
      division: primary.role || undefined,
      chainId: primary.id,
      blockHeight: primary.bestHeight ?? primary.finalizedHeight,
      finalizedHeight: primary.finalizedHeight,
      validatorCount: nodes.filter((n) => (n.role || '').toLowerCase().includes('authority')).length || undefined,
      status: primary.status || 'running',
    });
  }

  const openProjects = new Map<string, { name?: string; division?: string; projectType?: string }>();
  for (const p of Array.isArray(projRes.data?.projects) ? projRes.data.projects : []) {
    if ((p.status || '').toLowerCase() !== 'closed') {
      openProjects.set(String(p.id), { name: p.name, division: p.division, projectType: p.projectType });
    }
  }

  const deployments = Array.isArray(depRes.data?.deployments) ? depRes.data.deployments : [];
  for (const d of deployments) {
    const projId = d.projectId ? String(d.projectId) : '';
    const project = projId ? openProjects.get(projId) : undefined;
    if (projId && !project) {
      continue;
    }
    const division = String(d.division || project?.division || '').toLowerCase();
    const isDedicatedNetwork =
      project?.projectType === 'blockchain' ||
      division === 'enterprise' ||
      division === 'govt' ||
      typeof d.blockHeight === 'number' ||
      typeof d.finalizedHeight === 'number' ||
      typeof d.validatorCount === 'number' ||
      Boolean(d.rpcUrl) ||
      Boolean(d.chainId);
    if (!isDedicatedNetwork) {
      continue;
    }
    networks.push({
      id: String(d.id),
      name: String(d.name || project?.name || projId || d.id),
      division: division || (d.target === 'local' ? 'private' : undefined),
      chainId: d.chainId ? String(d.chainId) : undefined,
      blockHeight: typeof d.blockHeight === 'number' ? d.blockHeight : undefined,
      finalizedHeight: typeof d.finalizedHeight === 'number' ? d.finalizedHeight : undefined,
      validatorCount: typeof d.validatorCount === 'number' ? d.validatorCount : undefined,
      status: String(d.status || 'unknown'),
    });
  }

  return NextResponse.json({ networks });
}
