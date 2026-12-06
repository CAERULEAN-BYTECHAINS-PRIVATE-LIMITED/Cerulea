import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getSession();
  if (!session?.user?.id || !session?.accessToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const res = await proxyToCeruleaApis<{ ok?: boolean; deployments?: any[] }>('/api/deployments', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${session.accessToken}`,
      'x-cerulea-device': session.deviceId || 'web-browser',
    },
  });

  if (!res.proxied) {
    return NextResponse.json(
      { error: res.error || 'Cerulea APIs unreachable', networks: [] },
      { status: res.status }
    );
  }

  const deployments = Array.isArray(res.data?.deployments) ? res.data.deployments : [];
  const networks = deployments.map((d: any) => ({
    id: String(d.id),
    name: String(d.name || d.projectId || d.id),
    type: d.target === 'local' ? 'devnet' : 'L1',
    status: String(d.status || 'live'),
    lastBlock: String(d.updatedAt || d.createdAt || new Date().toISOString()),
  }));

  return NextResponse.json({ networks });
}
