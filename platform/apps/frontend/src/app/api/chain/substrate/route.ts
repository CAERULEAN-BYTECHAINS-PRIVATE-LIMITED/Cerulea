import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';
import { runCeruleaBridge } from '@/lib/chain-bridge';

export const dynamic = 'force-dynamic';

type Target = 'native' | 'wasm' | 'evm';
type Project = {
  blueprintVersion?: number;
  buildStateJson?: string | Record<string, unknown>;
};

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.user?.id || !session.accessToken) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await req.json();
    const projectId = typeof body?.projectId === 'string' ? body.projectId.trim() : '';
    const target = body?.substrate as Target;
    const action = typeof body?.action === 'string' ? body.action.trim() : '';
    if (!projectId || !['native', 'wasm', 'evm'].includes(target) || action.length > 128) {
      return NextResponse.json({ ok: false, error: 'Provide a project, valid substrate, and an action name of at most 128 characters.' }, { status: 400 });
    }

    const headers = {
      Authorization: `Bearer ${session.accessToken}`,
      'x-cerulea-device': session.deviceId || 'web-browser',
    };
    const projectRes = await proxyToCeruleaApis<{ project?: Project }>(
      `/api/projects/${encodeURIComponent(projectId)}`,
      { method: 'GET', headers },
    );
    if (!projectRes.ok || !projectRes.data?.project) {
      return NextResponse.json({ ok: false, error: 'Project not found or unavailable.' }, { status: projectRes.status === 403 ? 403 : 404 });
    }
    const project = projectRes.data.project;
    const state = typeof project.buildStateJson === 'string'
      ? JSON.parse(project.buildStateJson)
      : project.buildStateJson || {};
    const chain = state.chainDeployment;
    if (chain?.status !== 'active' || typeof chain.deploymentId !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(chain.deploymentId)) {
      return NextResponse.json({ ok: false, error: 'The project has no active on-chain Blueprint deployment.' }, { status: 409 });
    }
    const rpcUrl = chain.rpcUrl;
    if (typeof rpcUrl !== 'string' || !/^https?:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(rpcUrl)) {
      return NextResponse.json({ ok: false, error: 'The saved chain RPC address is invalid.' }, { status: 422 });
    }

    const args = [
      'select-substrate', '--rpc', rpcUrl,
      '--deployment', chain.deploymentId,
      '--substrate', target,
    ];
    if (action) args.push('--action', action);
    const { parsed } = await runCeruleaBridge(args);
    const patch = action
      ? { actionSubstrates: { ...(state.actionSubstrates || {}), [action]: target } }
      : { substrate: { target }, chainDeployment: { ...chain, substrate: target } };
    const saved = await proxyToCeruleaApis(
      `/api/projects/${encodeURIComponent(projectId)}/build-state`,
      {
        method: 'PUT',
        headers,
        body: JSON.stringify({ expectedVersion: project.blueprintVersion, ...patch }),
      },
    );
    if (!saved.ok) {
      return NextResponse.json({
        ok: false,
        error: 'The target changed on-chain, but the project build state could not be updated.',
        txHash: parsed?.txHash,
        deploymentId: chain.deploymentId,
      }, { status: saved.status === 409 ? 409 : 502 });
    }
    return NextResponse.json({ ok: true, ...parsed, projectId });
  } catch (error: unknown) {
    return NextResponse.json({
      ok: false,
      error: error instanceof Error ? error.message : 'Substrate selection failed.',
    }, { status: 500 });
  }
}
