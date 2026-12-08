import { NextResponse } from 'next/server';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const auth = req.headers.get('authorization');
  const proxied = await proxyToCeruleaApis(`/api/deployments/${encodeURIComponent(id)}`, {
    method: 'GET',
    headers: auth ? { Authorization: auth } : {},
  });
  if (proxied.proxied) {
    return NextResponse.json(proxied.data, { status: proxied.status ?? 200 });
  }
  return NextResponse.json(
    {
      ok: false,
      error: {
        code: 'CERULEA_APIS_UNAVAILABLE',
        message: 'Cerulea APIs control plane is not reachable.',
      },
    },
    { status: 503 },
  );
}
