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
    const calldata = typeof body?.calldata === 'string' ? body.calldata.trim() : '0x';
    const budgetLimit = body?.budgetLimit === undefined ? 1_000_000 : Number(body.budgetLimit);
    const sealedValues = body?.sealedValues;

    if (!projectId || !deploymentId || !action) {
      return NextResponse.json({ ok: false, error: 'projectId, deploymentId, and action are required' }, { status: 400 });
    }
    if (!/^0x(?:[0-9a-fA-F]{2})*$/.test(calldata) || !Number.isSafeInteger(budgetLimit) || budgetLimit <= 0) {
      return NextResponse.json({ ok: false, error: 'calldata must be hexadecimal and budgetLimit a positive safe integer.' }, { status: 400 });
    }
    if (sealedValues !== undefined && (!Array.isArray(sealedValues) || sealedValues.length > 256
      || sealedValues.some((value) => !value || typeof value !== 'object'
        || !/^[a-z][a-z0-9_]{0,127}$/.test(String(value.collection ?? ''))
        || !/^[a-z][a-z0-9_]{0,127}$/.test(String(value.field ?? ''))
        || (value.recordKey !== undefined && (!/^0x(?:[0-9a-fA-F]{2})+$/.test(String(value.recordKey))
          || String(value.recordKey).length > 514))
        || (value.recordKey === undefined && value.recordArgument !== undefined
          && !/^[a-z][a-z0-9_]{0,127}$/.test(String(value.recordArgument)))
        || !Number.isSafeInteger(value.epoch) || value.epoch < 1
        || !/^0x(?:[0-9a-fA-F]{2})+$/.test(String(value.sealed ?? ''))
        || String(value.sealed).length > 131074))) {
      return NextResponse.json({ ok: false, error: 'sealedValues must contain bounded ciphertexts, canonical record keys, and key epochs.' }, { status: 400 });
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
    const buildState = projectRes.data.project.buildStateJson
      ? JSON.parse(projectRes.data.project.buildStateJson) as { chainDeployment?: { deploymentId?: string; rpcUrl?: string; status?: string } }
      : {};
    const chainDeployment = buildState.chainDeployment;
    const savedDeploymentId = chainDeployment?.status === 'active' ? chainDeployment.deploymentId : null;
    if (!savedDeploymentId || String(savedDeploymentId).toLowerCase() !== deploymentId.toLowerCase()) {
      return NextResponse.json({ ok: false, error: 'Deployment does not belong to the selected project.' }, { status: 403 });
    }

    const rpcUrl = typeof chainDeployment?.rpcUrl === 'string' ? chainDeployment.rpcUrl.trim() : '';
    if (!/^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(rpcUrl)) {
      return NextResponse.json({ ok: false, error: 'The saved chain RPC address is invalid.' }, { status: 422 });
    }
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
        '--calldata',
        calldata,
        '--budget-limit',
        String(budgetLimit),
        ...(sealedValues?.length ? ['--sealed-values', JSON.stringify(sealedValues)] : []),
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
