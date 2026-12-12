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
    const deploymentId = String(body?.deploymentId || '').trim();
    const projectId = String(body?.projectId || '').trim();
    const action = String(body?.action || '').trim();
    const argsObj = body?.args && typeof body.args === 'object' ? body.args : {};

    if (!projectId || !deploymentId || !action) {
      return NextResponse.json({ ok: false, error: 'projectId, deploymentId, and action are required' }, { status: 400 });
    }

    const projectRes = await proxyToCeruleaApis<{ project?: { blueprintJson?: string | Record<string, unknown>; buildStateJson?: string } }>(
      `/api/projects/${encodeURIComponent(projectId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          'x-cerulea-device': session.deviceId || 'web-browser',
        },
      }
    );
    if (!projectRes.ok || !projectRes.data?.project) {
      return NextResponse.json({ ok: false, error: 'Project access was refused.' }, { status: projectRes.status === 403 ? 403 : 404 });
    }
    const rawBlueprint = projectRes.data.project.blueprintJson;
    const blueprint = typeof rawBlueprint === 'string' ? JSON.parse(rawBlueprint) : rawBlueprint;
    const buildState = projectRes.data.project.buildStateJson
      ? JSON.parse(projectRes.data.project.buildStateJson) as { chainDeployment?: { deploymentId?: string; rpcUrl?: string; status?: string } }
      : {};
    const chainDeployment = buildState.chainDeployment;
    const savedDeploymentId = chainDeployment
      ? chainDeployment.status === 'active' ? chainDeployment.deploymentId : null
      : blueprint?.deploymentId;
    if (!savedDeploymentId || String(savedDeploymentId).toLowerCase() !== deploymentId.toLowerCase()) {
      return NextResponse.json({ ok: false, error: 'Deployment does not belong to the selected project.' }, { status: 403 });
    }

    const requestedRpc = typeof chainDeployment?.rpcUrl === 'string'
      ? chainDeployment.rpcUrl.trim()
      : typeof blueprint?.rpcUrl === 'string' ? blueprint.rpcUrl.trim() : '';
    const rpcUrl =
      /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(requestedRpc)
        ? requestedRpc
        : process.env.CERULEA_NODE_RPC_URL || 'http://127.0.0.1:9944';
    const { parsed } = await runCeruleaBridge(
      [
        'execute-action',
        '--rpc',
        rpcUrl,
        '--deployment',
        deploymentId,
        '--action',
        action,
        '--args',
        JSON.stringify(argsObj),
      ],
      120_000
    );
    return NextResponse.json({ ok: true, ...parsed });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.stderr || err?.message || 'Action execution failed' },
      { status: 500 }
    );
  }
}
