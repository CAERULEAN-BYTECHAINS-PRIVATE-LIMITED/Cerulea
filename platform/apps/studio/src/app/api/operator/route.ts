import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { forwardToCeruleaApis } from '@/lib/cerulea-apis';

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

  const session = await getSession();
  const accessToken = session?.accessToken;
  return forwardToCeruleaApis(req, `/api/operator/${endpoint}`, {
    method: 'GET',
    accessToken,
    deviceId: session?.deviceId,
  });
}
