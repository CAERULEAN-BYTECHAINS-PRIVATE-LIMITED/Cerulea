import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { db } from '@/db/client';
import { projects } from '@/db/schema';
import { eq } from 'drizzle-orm';

export const dynamic = 'force-dynamic';

type LiveNode = {
  id: string;
  role: 'Validator' | 'RPC' | 'Archival';
  status: 'Active' | 'Down' | 'Syncing';
  region: string;
  uptime: number;
  network: string;
  cpuPct: number;
  memPct: number;
};

async function rpcCall<T>(url: string, method: string): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3_000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: [] }),
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.result ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function probeNodes(httpUrl: string, networkName: string): Promise<LiveNode[]> {
  const [health, localPeerId, peers] = await Promise.all([
    rpcCall<{ isSyncing?: boolean; peers?: number }>(httpUrl, 'system_health'),
    rpcCall<string>(httpUrl, 'system_localPeerId'),
    rpcCall<Array<{ peerId?: string; roles?: string }>>(httpUrl, 'system_peers'),
  ]);

  if (!health && !localPeerId) return [];

  const status: LiveNode['status'] = health?.isSyncing ? 'Syncing' : 'Active';
  const out: LiveNode[] = [
    {
      id: localPeerId ? localPeerId.slice(0, 18) : `${networkName.toLowerCase().replace(/\s+/g, '-')}-rpc`,
      role: 'RPC',
      status,
      region: '—',
      uptime: status === 'Active' ? 100 : 0,
      network: networkName,
      cpuPct: 0,
      memPct: 0,
    },
  ];

  if (Array.isArray(peers)) {
    for (const p of peers) {
      const roleStr = (p.roles || '').toLowerCase();
      const role: LiveNode['role'] = roleStr.includes('authority')
        ? 'Validator'
        : roleStr.includes('full')
          ? 'Archival'
          : 'RPC';
      out.push({
        id: p.peerId ? p.peerId.slice(0, 18) : `peer-${out.length}`,
        role,
        status: 'Active',
        region: '—',
        uptime: 100,
        network: networkName,
        cpuPct: 0,
        memPct: 0,
      });
    }
  }

  return out;
}

export async function GET() {
  const session = await getSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const publicRpc = process.env.RPC_HTTP_PUBLIC || process.env.NEXT_PUBLIC_RPC_HTTP_PUBLIC || '';
    const privateRpc = process.env.RPC_HTTP_PRIVATE || process.env.NEXT_PUBLIC_RPC_HTTP_PRIVATE || '';

    const [pubNodes, privNodes, userProjects] = await Promise.all([
      publicRpc ? probeNodes(publicRpc, 'Cerulea Public Chain') : Promise.resolve([]),
      privateRpc ? probeNodes(privateRpc, 'Cerulea Private Chain') : Promise.resolve([]),
      db
        .select({ id: projects.id, name: projects.name, status: projects.status })
        .from(projects)
        .where(eq(projects.userId, session.user.id)),
    ]);

    const projectNodes: LiveNode[] = userProjects.map((p) => ({
      id: p.id,
      role: 'Validator',
      status: p.status === 'active' ? 'Active' : 'Syncing',
      region: '—',
      uptime: 0,
      network: p.name,
      cpuPct: 0,
      memPct: 0,
    }));

    return NextResponse.json({ nodes: [...pubNodes, ...privNodes, ...projectNodes] });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
