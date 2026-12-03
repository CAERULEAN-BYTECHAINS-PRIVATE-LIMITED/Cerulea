import { NextResponse } from 'next/server';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const body = await req.text();
  const auth = req.headers.get('authorization');
  const proxied = await proxyToCeruleaApis('/api/compiler/compile', {
    method: 'POST',
    headers: auth ? { Authorization: auth } : {},
    body,
  });
  if (proxied.proxied) {
    return NextResponse.json(proxied.data, { status: proxied.status ?? 200 });
  }
  return NextResponse.json(
    {
      ok: false,
      error: {
        code: 'CERULEA_APIS_UNAVAILABLE',
        message: 'Cerulea APIs compiler is not reachable.',
        fix: 'Start Cerulea APIs on port 4000 and set CERULEA_APIS_URL.',
      },
    },
    { status: 503 }
  );
}
