import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getSession();
  if (!session?.accessToken) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${session.accessToken}`,
    ...(session.deviceId ? { 'x-cerulea-device': session.deviceId } : {}),
  };

  const projRes = await proxyToCeruleaApis<{ projects?: Array<{ id: string; name?: string }> }>(
    '/api/projects',
    { method: 'GET', headers },
  );
  if (!projRes.proxied) {
    return NextResponse.json(
      { ok: false, error: projRes.error || 'Cerulea APIs unavailable.' },
      { status: projRes.status || 503 },
    );
  }
  if (!projRes.ok) {
    return NextResponse.json(projRes.data ?? { ok: false }, { status: projRes.status });
  }

  const projects = projRes.data?.projects ?? [];
  const checkpointLists = await Promise.all(
    projects.slice(0, 20).map(async (p) => {
      const cpRes = await proxyToCeruleaApis<{ checkpoints?: unknown[] }>(
        `/api/projects/${encodeURIComponent(p.id)}/checkpoints`,
        { method: 'GET', headers },
      );
      const list = cpRes.ok && Array.isArray(cpRes.data?.checkpoints) ? cpRes.data.checkpoints : [];
      return list.map((cp) => ({
        ...(cp && typeof cp === 'object' ? (cp as Record<string, unknown>) : {}),
        projectId: p.id,
        projectName: p.name,
      }));
    }),
  );

  return NextResponse.json({
    ok: true,
    snapshots: checkpointLists.flat(),
  });
}
