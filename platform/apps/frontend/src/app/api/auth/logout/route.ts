import { NextResponse } from 'next/server';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const auth = req.headers.get('authorization');
  if (auth) {
    const proxied = await proxyToCeruleaApis('/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: auth },
    });
    if (proxied.proxied) {
      return NextResponse.json(proxied.data, { status: proxied.status ?? 200 });
    }
  }
  return NextResponse.json({ ok: true }, { status: 200 });
}
