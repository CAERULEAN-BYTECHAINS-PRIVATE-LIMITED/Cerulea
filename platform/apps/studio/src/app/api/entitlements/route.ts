import { NextResponse } from 'next/server';
import { isDivision } from '@/lib/division';
import { resolveServerEntitlements } from '@/lib/entitlements';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const rawDivision = url.searchParams.get('division');
  const workspaceId = url.searchParams.get('workspaceId');
  const division = isDivision(rawDivision) ? rawDivision : null;

  const result = await resolveServerEntitlements({ division, workspaceId });
  if (!result.authenticated) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  return NextResponse.json({
    ok: true,
    isOperator: result.isOperator,
    division: result.division,
    workspaceId: result.workspaceId,
    entitlement: result.entitlement,
  });
}
