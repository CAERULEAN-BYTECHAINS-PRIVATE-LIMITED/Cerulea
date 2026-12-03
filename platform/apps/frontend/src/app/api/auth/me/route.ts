import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';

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
  const session = await getSession();
  if (!session?.user) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  return NextResponse.json({ ok: true, user: session.user }, { status: 200 });
}
