import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { forwardToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const session = await getSession();
  const auth = req.headers.get('authorization');
  if (!session?.accessToken && !auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  const url = new URL(req.url);
  const qs = url.search || '';
  return forwardToCeruleaApis(req, `/api/deployments${qs}`, {
    method: 'GET',
    accessToken: session?.accessToken,
    deviceId: session?.deviceId,
  });
}

export async function POST(req: Request) {
  const session = await getSession();
  const auth = req.headers.get('authorization');
  if (!session?.accessToken && !auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  return forwardToCeruleaApis(req, '/api/deployments', {
    method: 'POST',
    accessToken: session?.accessToken,
    deviceId: session?.deviceId,
    timeoutMs: 60_000,
  });
}
