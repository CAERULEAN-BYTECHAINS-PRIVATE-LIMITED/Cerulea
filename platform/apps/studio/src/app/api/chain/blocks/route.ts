import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { callNodeRpc } from '@/lib/cerulea-node';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const blockNumberParam = searchParams.get('number');
  if (blockNumberParam !== null) {
    const blockNumber = Number(blockNumberParam);
    if (!Number.isFinite(blockNumber) || blockNumber < 0) {
      return NextResponse.json({ ok: false, error: 'Invalid block number' }, { status: 400 });
    }
    const detail = await callNodeRpc('cerulea_getBlockDetail', [blockNumber]);
    if (!detail.ok) {
      return NextResponse.json({ ok: true, nodeOnline: false, block: null, error: detail.error });
    }
    return NextResponse.json({ ok: true, nodeOnline: true, block: detail.result ?? null });
  }

  const limitRaw = Number(searchParams.get('limit') ?? '10');
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 50) : 10;
  const beforeParam = searchParams.get('before');
  const before = beforeParam !== null && Number.isFinite(Number(beforeParam)) ? Number(beforeParam) : null;

  const reply = await callNodeRpc<unknown[]>('cerulea_getRecentBlocks', [limit, before]);
  if (!reply.ok) {
    return NextResponse.json({ ok: true, nodeOnline: false, blocks: [], error: reply.error });
  }

  return NextResponse.json({
    ok: true,
    nodeOnline: true,
    blocks: Array.isArray(reply.result) ? reply.result : [],
  });
}
