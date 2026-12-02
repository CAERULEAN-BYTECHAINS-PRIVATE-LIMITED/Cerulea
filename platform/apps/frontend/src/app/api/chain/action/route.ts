import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { runCeruleaBridge } from '@/lib/chain-bridge';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const deploymentId = String(body?.deploymentId || '').trim();
    const action = String(body?.action || '').trim();
    const argsObj = body?.args && typeof body.args === 'object' ? body.args : {};
    const typesObj = body?.paramTypes && typeof body.paramTypes === 'object' ? body.paramTypes : {};

    if (!deploymentId || !action) {
      return NextResponse.json({ ok: false, error: 'deploymentId and action are required' }, { status: 400 });
    }

    const requestedRpc = typeof body?.targetRpcUrl === 'string' ? body.targetRpcUrl.trim() : '';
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
        '--types',
        JSON.stringify(typesObj),
      ],
      60_000
    );
    return NextResponse.json({ ok: true, ...parsed });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.stderr || err?.message || 'Action execution failed' },
      { status: 500 }
    );
  }
}
