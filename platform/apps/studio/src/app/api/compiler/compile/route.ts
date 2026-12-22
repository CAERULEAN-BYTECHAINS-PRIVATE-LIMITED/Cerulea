import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { forwardToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const session = await getSession();
  const auth = req.headers.get('authorization');
  if (!session?.accessToken && !auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  return forwardToCeruleaApis(req, '/api/compiler/compile', {
    method: 'POST',
    accessToken: session?.accessToken,
    deviceId: session?.deviceId,
  });
}
