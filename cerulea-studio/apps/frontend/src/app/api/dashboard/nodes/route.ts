import os from 'node:os';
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

function getHostMetrics(): { cpuPct: number; memPct: number } {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const memPct = totalMem > 0 ? Math.round(((totalMem - freeMem) / totalMem) * 100) : 0;

  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.idle + cpu.times.irq;
  }
  const cpuPct = total > 0 ? Math.round(((total - idle) / total) * 100) : 0;
  return {
    cpuPct: Math.max(0, Math.min(100, cpuPct)),
    memPct: Math.max(0, Math.min(100, memPct)),
  };
}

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

async function probeNodes(
  httpUrl: string,
  networkName: string,
  region: string,
  defaultRole: LiveNode['role'],
  hostMetrics: { cpuPct: number; memPct: number },
): Promise<LiveNode[]> {
  const [health, localPeerId, peers] = await Promise.all([
    rpcCall<{ isSyncing?: boolean; peers?: number }>(httpUrl, 'system_health'),
    rpcCall<string>(httpUrl, 'system_localPeerId'),
    rpcCall<Array<{ peerId?: string; roles?: string }>>(httpUrl, 'system_peers'),
  ]);

  if (!health && !localPeerId) return [];

  const status: LiveNode['status'] = health?.isSyncing ? 'Syncing' : 'Active';
  const out: LiveNode[] = [
    {
      id: localPeerId ? localPeerId.slice(0, 18) : `${networkName.toLowerCase().replace(/\s+/g, '-')}-node`,
      role: defaultRole,
      status,
      region,
      uptime: status === 'Active' ? 100 : 0,
      network: networkName,
      cpuPct: hostMetrics.cpuPct,
      memPct: hostMetrics.memPct,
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
        region,
        uptime: 100,
        network: networkName,
        cpuPct: hostMetrics.cpuPct,
        memPct: hostMetrics.memPct,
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
    const hostMetrics = getHostMetrics();
    const apiBase = (process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');
    const publicRpc = process.env.RPC_HTTP_PUBLIC || process.env.NEXT_PUBLIC_RPC_HTTP_PUBLIC || '';
    const privateRpc = process.env.RPC_HTTP_PRIVATE || process.env.NEXT_PUBLIC_RPC_HTTP_PRIVATE || '';

    const [pubNodes, privNodes, userProjects] = await Promise.all([
      publicRpc
        ? probeNodes(publicRpc, 'Cerulea Public Chain', 'global', 'RPC', hostMetrics)
        : Promise.resolve([]),
      privateRpc
        ? probeNodes(privateRpc, 'Cerulea Private Chain', 'local', 'Validator', hostMetrics)
        : Promise.resolve([]),
      db
        .select({ id: projects.id, name: projects.name, projectType: projects.projectType, status: projects.status })
        .from(projects)
        .where(eq(projects.userId, session.user.id)),
    ]);

    // Real managed private chains from Cerulea API (`GET /v1/chains`) — NEVER include dApps.
    const chainNameByProject = new Map(
      userProjects.filter((p) => p.projectType === 'blockchain').map((p) => [p.id, p.name]),
    );
    const managedNodes: LiveNode[] = [];
    if (apiBase) {
      try {
        const res = await fetch(`${apiBase}/v1/chains`, { cache: 'no-store' });
        if (res.ok) {
          const json = (await res.json()) as {
            chains?: Array<{
              deploymentId: string;
              projectId: string;
              region: string;
              rpcUrl: string;
              rpcPort: number;
              status: string;
            }>;
          };
          for (const c of json.chains ?? []) {
            if (c.status !== 'running') continue;
            const netName = `${chainNameByProject.get(c.projectId) ?? c.deploymentId} (:${c.rpcPort})`;
            const probed = await probeNodes(c.rpcUrl, netName, c.region || 'local', 'Validator', hostMetrics);
            if (probed.length > 0) {
              managedNodes.push(...probed);
            } else {
              managedNodes.push({
                id: c.deploymentId,
                role: 'Validator',
                status: 'Down',
                region: c.region || 'local',
                uptime: 0,
                network: netName,
                cpuPct: 0,
                memPct: 0,
              });
            }
          }
        }
      } catch {
        // API unreachable; return already-probed nodes
      }
    }

    return NextResponse.json({
      nodes: [...pubNodes, ...privNodes, ...managedNodes],
      hostMetrics,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
