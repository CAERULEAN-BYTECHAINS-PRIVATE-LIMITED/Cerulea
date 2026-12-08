import { NextResponse } from 'next/server';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

const ALLOWED_ENDPOINTS = new Set([
  'summary',
  'users',
  'projects',
  'deployments',
  'billing',
  'invoices',
  'support',
  'audit',
  'security',
  'telemetry',
  'limits',
  'networks',
  'workspaces',
]);

export async function GET(req: Request) {
  const url = new URL(req.url);
  const endpoint = url.searchParams.get('endpoint') || 'summary';
  if (!ALLOWED_ENDPOINTS.has(endpoint)) {
    return NextResponse.json({ ok: false, error: 'Unsupported operator endpoint' }, { status: 400 });
  }

  const auth = req.headers.get('authorization');
  const proxied = await proxyToCeruleaApis(`/api/operator/${endpoint}`, {
    method: 'GET',
    headers: auth ? { Authorization: auth } : {},
  });

  if (proxied.proxied) {
    return NextResponse.json(proxied.data, { status: proxied.status ?? 200 });
  }

  return NextResponse.json({ ok: true, offline: true, endpoint });
}
