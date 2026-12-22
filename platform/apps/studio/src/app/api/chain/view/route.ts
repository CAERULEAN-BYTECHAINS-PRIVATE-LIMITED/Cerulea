import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { runCeruleaBridge } from '@/lib/chain-bridge';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.user?.id || !session.accessToken) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await req.json();
    const projectId = String(body?.projectId ?? '').trim();
    const deploymentId = String(body?.deploymentId ?? '').trim();
    const view = String(body?.view ?? '').trim();
    if (!projectId || !/^0x[0-9a-fA-F]{64}$/.test(deploymentId)
      || !/^[a-z][a-z0-9_]{0,127}$/.test(view)) {
      return NextResponse.json({ ok: false, error: 'A project, deployment, and declared view are required.' }, { status: 400 });
    }
    const projectRes = await proxyToCeruleaApis<{ project?: { buildStateJson?: string } }>(
      `/api/projects/${encodeURIComponent(projectId)}`,
      { method: 'GET', headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'x-cerulea-device': session.deviceId || 'web-browser',
      } },
    );
    if (!projectRes.ok || !projectRes.data?.project) {
      return NextResponse.json({ ok: false, error: 'Project access was refused.' }, { status: 403 });
    }
    const state = projectRes.data.project.buildStateJson
      ? JSON.parse(projectRes.data.project.buildStateJson) as { chainDeployment?: { deploymentId?: string; rpcUrl?: string; status?: string } }
      : {};
    const saved = state.chainDeployment;
    if (saved?.status !== 'active' || saved.deploymentId?.toLowerCase() !== deploymentId.toLowerCase()) {
      return NextResponse.json({ ok: false, error: 'Deployment does not belong to this project.' }, { status: 403 });
    }
    const rpcUrl = saved.rpcUrl?.trim() ?? '';
    if (!/^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(rpcUrl)) {
      return NextResponse.json({ ok: false, error: 'The saved chain RPC address is invalid.' }, { status: 422 });
    }
    const { parsed } = await runCeruleaBridge(['evaluate-view', '--rpc', rpcUrl,
      '--deployment', deploymentId, '--view', view], 30_000);
    return NextResponse.json(parsed);
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error?.stderr || error?.message || 'View evaluation failed.' }, { status: 500 });
  }
}
