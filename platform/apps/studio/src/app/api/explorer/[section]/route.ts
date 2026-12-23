import { NextResponse } from 'next/server';
import { forwardToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

const ALLOWED_SECTIONS = new Set([
  'chains',
  'overview',
  'blocks',
  'transactions',
  'records',
  'accounts',
  'contracts',
  'validators',
  'nodes',
  'consensus',
  'governance',
  'deployments',
  'search',
]);

export async function GET(
  req: Request,
  context: { params: Promise<{ section: string }> | { section: string } },
) {
  const { section } = await context.params;
  if (!ALLOWED_SECTIONS.has(section)) {
    return NextResponse.json({ ok: false, error: 'Unsupported explorer section' }, { status: 400 });
  }
  const url = new URL(req.url);
  const query = url.search || '';
  return forwardToCeruleaApis(req, `/api/explorer/${section}${query}`, { method: 'GET' });
}
