import { NextResponse } from 'next/server';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const res = await proxyToCeruleaApis('/health', { method: 'GET' });
  if (!res.proxied) {
    return NextResponse.json(
      { ok: false, error: res.error || 'Cerulea APIs unreachable' },
      { status: res.status }
    );
  }
  return NextResponse.json(res.data ?? { ok: res.ok }, { status: res.status });
}
