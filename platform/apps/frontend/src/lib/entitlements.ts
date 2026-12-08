import { cookies, headers } from 'next/headers';
import { getSession } from '@/lib/auth';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';
import { type Division, isDivision } from '@/lib/division';

export interface ResolvedEntitlement {
  tierId: string;
  features: Record<string, boolean>;
  limits: Record<string, number>;
}

export interface ServerEntitlementResult {
  authenticated: boolean;
  isOperator: boolean;
  division: Division | null;
  workspaceId: string | null;
  entitlement: ResolvedEntitlement | null;
}

export async function resolveServerEntitlements(opts: {
  division?: Division | null;
  workspaceId?: string | null;
} = {}): Promise<ServerEntitlementResult> {
  const session = await getSession();
  const hdrs = await headers();
  const cookieStore = await cookies();

  const headerDiv = hdrs.get('x-cerulea-division');
  const cookieDiv = cookieStore.get('cerulea_division')?.value;
  const division: Division | null =
    opts.division ??
    (isDivision(headerDiv) ? headerDiv : isDivision(cookieDiv) ? cookieDiv : null);

  if (!session?.accessToken) {
    return {
      authenticated: false,
      isOperator: false,
      division,
      workspaceId: opts.workspaceId ?? null,
      entitlement: null,
    };
  }

  const isOperator = session.user?.role === 'operator';
  const authHeaders: Record<string, string> = {
    Authorization: `Bearer ${session.accessToken}`,
    ...(session.deviceId ? { 'x-cerulea-device': session.deviceId } : {}),
  };

  let workspaceId = opts.workspaceId ?? null;
  if (!workspaceId) {
    const wsRes = await proxyToCeruleaApis<{
      workspaces?: Array<{ id: string; application?: string; division?: string }>;
    }>('/api/workspaces', { method: 'GET', headers: authHeaders });
    const list = wsRes.data?.workspaces ?? [];
    const matching = division
      ? list.find((w) => (w.application || w.division) === division)
      : undefined;
    workspaceId = (matching ?? list[0])?.id ?? null;
  }

  const query = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : '';
  const entRes = await proxyToCeruleaApis<{ ok?: boolean; entitlement?: ResolvedEntitlement }>(
    `/api/licensing/entitlements${query}`,
    { method: 'GET', headers: authHeaders },
  );

  return {
    authenticated: true,
    isOperator,
    division,
    workspaceId,
    entitlement: entRes.ok && entRes.data?.entitlement ? entRes.data.entitlement : null,
  };
}

export function hasEntitlementFeature(
  result: ServerEntitlementResult,
  feature: string,
): boolean {
  if (result.isOperator) return true;
  if (!result.entitlement) return false;
  return Boolean(result.entitlement.features?.[feature]);
}
