import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { forwardToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  const auth = req.headers.get('authorization');
  if (!session?.accessToken && !auth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  const { id } = await context.params;
  return forwardToCeruleaApis(req, `/api/auth/sessions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    accessToken: session?.accessToken,
    deviceId: session?.deviceId,
  });
}
