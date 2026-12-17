import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { forwardToCeruleaApis, proxyToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = req.headers.get('authorization');
  if (auth) {
    const proxied = await proxyToCeruleaApis('/api/auth/me', {
      method: 'GET',
      headers: { Authorization: auth },
    });
    if (proxied.proxied) {
      return NextResponse.json(proxied.data, { status: proxied.status ?? 200 });
    }
  }
  const forwarded = await forwardToCeruleaApis(req, '/api/auth/me');
  if (forwarded.status !== 502) {
    return forwarded;
  }
  const session = await getSession();
  if (!session?.user) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  return NextResponse.json({ ok: true, user: session.user }, { status: 200 });
}

export async function PATCH(req: Request) {
  return forwardToCeruleaApis(req, '/api/auth/me');
}
