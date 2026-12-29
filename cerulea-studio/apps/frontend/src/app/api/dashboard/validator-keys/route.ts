import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { db } from '@/db/client';
import { projects } from '@/db/schema';
import { eq } from 'drizzle-orm';

export const dynamic = 'force-dynamic';

export type ValidatorKeyInfo = {
  deploymentId: string;
  chainId: string;
  projectName: string;
  peerId: string | null;
  rpcPort: number;
  p2pPort: number;
  genesisHash: string;
  dcfProfile: string;
  chainSpec: string;
  validatorCount: number;
  status: string;
  keySource: string;
};

async function rpcCall<T>(url: string, method: string, params: unknown[] = []): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3_000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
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

export async function GET() {
  const session = await getSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const apiBase = (process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');
    if (!apiBase) {
      return NextResponse.json({ validatorKeys: [] });
    }

    const [userProjects, chainsRes] = await Promise.all([
      db
        .select({ id: projects.id, name: projects.name, projectType: projects.projectType })
        .from(projects)
        .where(eq(projects.userId, session.user.id)),
      fetch(`${apiBase}/v1/chains`, { cache: 'no-store' }),
    ]);

    if (!chainsRes.ok) {
      return NextResponse.json({ validatorKeys: [] });
    }

    const nameByProject = new Map(
      userProjects.filter((p) => p.projectType === 'blockchain').map((p) => [p.id, p.name]),
    );
    const json = (await chainsRes.json()) as {
      chains?: Array<{
        deploymentId: string;
        projectId: string;
        chainId: string;
        chainSpec: string;
        dcfProfile: string;
        rpcUrl: string;
        rpcPort: number;
        p2pPort: number;
        genesisHash: string;
        validatorCount: number;
        status: string;
      }>;
    };

    const validatorKeys: ValidatorKeyInfo[] = await Promise.all(
      (json.chains ?? [])
        .filter((c) => c.status === 'running')
        .map(async (c) => {
          const [peerId, genesis] = await Promise.all([
            rpcCall<string>(c.rpcUrl, 'system_localPeerId'),
            rpcCall<string>(c.rpcUrl, 'chain_getBlockHash', [0]),
          ]);
          return {
            deploymentId: c.deploymentId,
            chainId: c.chainId,
            projectName: nameByProject.get(c.projectId) ?? c.deploymentId,
            peerId,
            rpcPort: c.rpcPort,
            p2pPort: c.p2pPort,
            genesisHash: genesis || c.genesisHash || '',
            dcfProfile: c.dcfProfile || 'DCF',
            chainSpec: c.chainSpec || 'dev',
            validatorCount: c.validatorCount || 1,
            status: peerId ? 'live' : 'unreachable',
            keySource: c.chainSpec === 'private' ? 'control-plane-keystore' : 'local-dev-keystore (Ed25519)',
          };
        }),
    );

    return NextResponse.json({ validatorKeys });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
