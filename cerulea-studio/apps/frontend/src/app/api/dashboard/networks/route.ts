import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { db } from '@/db/client';
import { projects } from '@/db/schema';
import { eq } from 'drizzle-orm';

export const dynamic = 'force-dynamic';

type RpcProbe = {
  blockHeight: number | null;
  nodeCount: number | null;
  status: 'live' | 'paused';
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

async function probeChainRpc(httpUrl: string): Promise<RpcProbe> {
  const [header, health] = await Promise.all([
    rpcCall<{ number?: string }>(httpUrl, 'chain_getHeader'),
    rpcCall<{ peers?: number }>(httpUrl, 'system_health'),
  ]);
  const blockHeight =
    header?.number && typeof header.number === 'string'
      ? parseInt(header.number, 16)
      : null;
  const nodeCount =
    typeof health?.peers === 'number' ? health.peers + 1 : null;
  return {
    blockHeight: Number.isFinite(blockHeight) ? blockHeight : null,
    nodeCount,
    status: blockHeight !== null ? 'live' : 'paused',
  };
}

async function fetchIndexerStats(apiBase: string, chain: 'public' | 'private') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3_000);
  try {
    const res = await fetch(`${apiBase}/network/stats?chain=${chain}`, {
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as {
      latestBlock?: number;
      tps?: number;
      activeValidators?: number;
      chainStatus?: 'healthy' | 'degraded' | 'down';
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function GET() {
  const session = await getSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const userProjects = await db
      .select({
        id: projects.id,
        name: projects.name,
        projectType: projects.projectType,
        status: projects.status,
        createdAt: projects.createdAt,
        updatedAt: projects.updatedAt,
      })
      .from(projects)
      .where(eq(projects.userId, session.user.id));

    const apiBase = (process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');
    const publicRpc = process.env.RPC_HTTP_PUBLIC || process.env.NEXT_PUBLIC_RPC_HTTP_PUBLIC || '';
    const privateRpc = process.env.RPC_HTTP_PRIVATE || process.env.NEXT_PUBLIC_RPC_HTTP_PRIVATE || '';

    // Fetch real managed private chains from Cerulea API (`GET /v1/chains`)
    let managedChains: Array<{
      deploymentId: string;
      projectId: string;
      chainId: string;
      chainSpec: string;
      dcfProfile: string;
      region: string;
      rpcUrl: string;
      rpcPort: number;
      p2pPort: number;
      validatorCount: number;
      status: string;
      headBlock: number | null;
      createdAt: number;
      updatedAt: number;
    }> = [];
    if (apiBase) {
      try {
        const res = await fetch(`${apiBase}/v1/chains`, { cache: 'no-store' });
        if (res.ok) {
          const json = (await res.json()) as { chains?: typeof managedChains };
          if (Array.isArray(json.chains)) {
            managedChains = json.chains;
          }
        }
      } catch {
        // Ignore if API unavailable; handled below
      }
    }

    const latestChainByProject = new Map<string, (typeof managedChains)[number]>();
    for (const c of managedChains) {
      const existing = latestChainByProject.get(c.projectId);
      if (!existing || c.createdAt > existing.createdAt) {
        latestChainByProject.set(c.projectId, c);
      }
    }

    const liveNetworks: Array<Record<string, unknown>> = [];

    if (publicRpc || apiBase) {
      const [probe, stats] = await Promise.all([
        publicRpc ? probeChainRpc(publicRpc) : Promise.resolve(null),
        apiBase ? fetchIndexerStats(apiBase, 'public') : Promise.resolve(null),
      ]);
      const blockHeight = probe?.blockHeight ?? (stats?.latestBlock && stats.latestBlock > 0 ? stats.latestBlock : null);
      const isLive = probe?.status === 'live' || stats?.chainStatus === 'healthy' || stats?.chainStatus === 'degraded';
      if (isLive || blockHeight !== null) {
        liveNetworks.push({
          id: 'cerulea-public',
          name: 'Cerulea Public Chain',
          type: 'Public L1',
          visibility: 'public',
          projectType: 'blockchain',
          status: isLive ? 'live' : 'paused',
          blockHeight,
          tps: stats?.tps ?? null,
          lastUpdated: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          nodeCount: stats?.activeValidators ?? probe?.nodeCount ?? null,
          region: 'global',
          rpcUrl: publicRpc || 'http://127.0.0.1:9944',
          rpcPort: 9944,
          consensusHealth:
            stats?.chainStatus === 'healthy'
              ? 100
              : stats?.chainStatus === 'degraded'
                ? 75
                : isLive
                  ? 100
                  : null,
          explorerQuery: 'public',
        });
      }
    }

    if (privateRpc) {
      const [probe, stats] = await Promise.all([
        probeChainRpc(privateRpc),
        apiBase ? fetchIndexerStats(apiBase, 'private') : Promise.resolve(null),
      ]);
      const blockHeight = probe.blockHeight ?? (stats?.latestBlock && stats.latestBlock > 0 ? stats.latestBlock : null);
      const isLive = probe.status === 'live' || stats?.chainStatus === 'healthy' || stats?.chainStatus === 'degraded';
      if (isLive || blockHeight !== null) {
        liveNetworks.push({
          id: 'cerulea-private',
          name: 'Cerulea Private Chain',
          type: 'Private L1',
          visibility: 'private',
          projectType: 'blockchain',
          status: isLive ? 'live' : 'paused',
          blockHeight,
          tps: stats?.tps ?? null,
          lastUpdated: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          nodeCount: stats?.activeValidators ?? probe.nodeCount ?? null,
          region: 'local',
          rpcUrl: privateRpc,
          consensusHealth:
            stats?.chainStatus === 'healthy'
              ? 100
              : stats?.chainStatus === 'degraded'
                ? 75
                : isLive
                  ? 100
                  : null,
          explorerQuery: 'private',
        });
      }
    }

    // Only include blockchain (private network) projects here — exclude dApps.
    const chainProjects = userProjects.filter((p) => p.projectType === 'blockchain');
    const projectNetworks = await Promise.all(
      chainProjects.map(async (p) => {
        const mc = latestChainByProject.get(p.id);
        let blockHeight: number | null = mc?.headBlock ?? null;
        let isLive = false;
        let nodeCount: number | null = mc?.validatorCount ?? null;

        if (mc?.rpcUrl && mc.status === 'running') {
          const probe = await probeChainRpc(mc.rpcUrl);
          if (probe.blockHeight !== null) {
            blockHeight = probe.blockHeight;
            isLive = true;
            nodeCount = probe.nodeCount ?? mc.validatorCount;
          }
        }

        const status = mc
          ? isLive
            ? 'live'
            : mc.status === 'provisioning'
              ? 'deploying'
              : 'paused'
          : p.status === 'active'
            ? 'paused'
            : 'building';

        return {
          id: mc?.deploymentId ?? p.id,
          projectId: p.id,
          name: p.name,
          type: mc ? `Private (${mc.dcfProfile})` : 'Private L1',
          visibility: 'private',
          projectType: 'blockchain',
          status,
          blockHeight,
          tps: null,
          lastUpdated: mc ? new Date(mc.updatedAt).toISOString() : p.updatedAt,
          createdAt: mc ? new Date(mc.createdAt).toISOString() : p.createdAt,
          nodeCount,
          region: mc?.region ?? 'local',
          rpcUrl: mc?.rpcUrl ?? null,
          rpcPort: mc?.rpcPort ?? null,
          p2pPort: mc?.p2pPort ?? null,
          consensusHealth: isLive ? 100 : null,
          explorerQuery: mc ? mc.deploymentId : null,
        };
      }),
    );

    return NextResponse.json({
      networks: [...liveNetworks, ...projectNetworks],
      counts: {
        all: liveNetworks.length + projectNetworks.length,
        public: [...liveNetworks, ...projectNetworks].filter((n) => n.visibility === 'public').length,
        private: [...liveNetworks, ...projectNetworks].filter((n) => n.visibility === 'private').length,
      },
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
