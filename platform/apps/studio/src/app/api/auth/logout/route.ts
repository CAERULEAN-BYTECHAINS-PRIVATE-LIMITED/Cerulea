import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const session = await getSession();
  const reqAuth = req.headers.get('authorization');
  const auth = session?.accessToken ? `Bearer ${session.accessToken}` : reqAuth;
  if (auth) {
    const proxied = await proxyToCeruleaApis('/api/auth/logout', {
      method: 'POST',
      headers: {
        Authorization: auth,
        ...(session?.deviceId ? { 'x-cerulea-device': session.deviceId } : {}),
      },
    });
    if (proxied.proxied) {
      return NextResponse.json(proxied.data ?? { ok: proxied.ok }, { status: proxied.status ?? 200 });
    }
  }
  return NextResponse.json({ ok: true }, { status: 200 });
}
