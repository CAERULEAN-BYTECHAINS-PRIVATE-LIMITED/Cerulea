import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { forwardToCeruleaApis, proxyToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const session = await getSession();
  const reqAuth = req.headers.get('authorization');
  const authHeader = session?.accessToken ? `Bearer ${session.accessToken}` : reqAuth;
  if (!authHeader) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const url = new URL(req.url);
  const action = url.searchParams.get('action') || 'summary';
  const headers: Record<string, string> = {
    Authorization: authHeader,
    ...(session?.deviceId ? { 'x-cerulea-device': session.deviceId } : {}),
  };

  if (action === 'add-ons') {
    return forwardToCeruleaApis(req, '/api/billing/add-ons', {
      method: 'GET',
      accessToken: session?.accessToken,
      deviceId: session?.deviceId,
    });
  }

  if (action === 'payment-methods') {
    return forwardToCeruleaApis(req, '/api/billing/payment-methods', {
      method: 'GET',
      accessToken: session?.accessToken,
      deviceId: session?.deviceId,
    });
  }

  if (action === 'invoice-document') {
    const id = url.searchParams.get('id') || '';
    if (!id) {
      return NextResponse.json({ ok: false, error: 'Invoice id is required.' }, { status: 400 });
    }
    return forwardToCeruleaApis(req, `/api/billing/invoices/${encodeURIComponent(id)}/document`, {
      method: 'GET',
      accessToken: session?.accessToken,
      deviceId: session?.deviceId,
    });
  }

  const wsRes = await proxyToCeruleaApis<{
    workspaces?: Array<{ id: string; name?: string; tier?: string; division?: string; application?: string }>;
  }>('/api/workspaces', { method: 'GET', headers });

  if (!wsRes.proxied) {
    return NextResponse.json(
      { ok: false, error: wsRes.error || 'Cerulea APIs unavailable.' },
      { status: wsRes.status || 503 },
    );
  }

  const workspaces = wsRes.data?.workspaces ?? [];
  const primaryWsId = url.searchParams.get('workspaceId') || workspaces[0]?.id;

  const [subRes, invRes, addOnsRes, catRes, usageRes] = await Promise.all([
    primaryWsId
      ? proxyToCeruleaApis<{ subscription?: Record<string, unknown> | null }>(
          `/api/billing/subscription?workspaceId=${encodeURIComponent(primaryWsId)}`,
          { method: 'GET', headers },
        )
      : Promise.resolve(null),
    primaryWsId
      ? proxyToCeruleaApis<{ invoices?: Array<Record<string, unknown>> }>(
          `/api/billing/invoices?workspaceId=${encodeURIComponent(primaryWsId)}`,
          { method: 'GET', headers },
        )
      : Promise.resolve(null),
    proxyToCeruleaApis<{ addOns?: Array<Record<string, unknown>> }>('/api/billing/add-ons', {
      method: 'GET',
      headers,
    }),
    proxyToCeruleaApis<{ tiers?: Array<Record<string, unknown>>; plans?: Array<Record<string, unknown>> }>(
      '/api/billing/catalogue',
      { method: 'GET', headers },
    ),
    primaryWsId
      ? proxyToCeruleaApis<{ usage?: Record<string, unknown>; limits?: Record<string, unknown> }>(
          `/api/licensing/usage?workspaceId=${encodeURIComponent(primaryWsId)}`,
          { method: 'GET', headers },
        )
      : Promise.resolve(null),
  ]);

  const rawSub = (subRes?.ok ? subRes.data?.subscription : null) as Record<string, unknown> | null;
  const catalogue = (catRes?.data?.tiers ?? catRes?.data?.plans ?? []) as Array<Record<string, unknown>>;
  const matchingPlan = rawSub
    ? catalogue.find((t) => String(t.id ?? t.tierId ?? '') === String(rawSub.tierId ?? rawSub.planId ?? ''))
    : undefined;

  const subscription = rawSub
    ? {
        ...rawSub,
        planId: rawSub.planId ?? rawSub.tierId,
        planName: rawSub.planName ?? matchingPlan?.name ?? rawSub.tierId,
        priceUsd:
          typeof rawSub.priceUsd === 'number'
            ? rawSub.priceUsd
            : typeof matchingPlan?.priceUsd === 'number'
            ? matchingPlan.priceUsd
            : typeof matchingPlan?.monthlyPriceUsd === 'number'
            ? matchingPlan.monthlyPriceUsd
            : undefined,
        interval: rawSub.interval ?? matchingPlan?.interval ?? undefined,
      }
    : null;

  return NextResponse.json({
    ok: true,
    workspaceId: primaryWsId ?? null,
    subscription,
    usage: usageRes?.ok ? usageRes.data?.usage ?? null : null,
    limits: usageRes?.ok ? usageRes.data?.limits ?? null : null,
    invoices: invRes?.ok && Array.isArray(invRes.data?.invoices) ? invRes.data.invoices : [],
    addOns: addOnsRes.ok && Array.isArray(addOnsRes.data?.addOns) ? addOnsRes.data.addOns : [],
  });
}

export async function POST(req: Request) {
  const session = await getSession();
  const reqAuth = req.headers.get('authorization');
  if (!session?.accessToken && !reqAuth) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const action = String(body?.action || '');

  const routeMap: Record<string, string> = {
    checkout: '/api/billing/checkout',
    'change-tier': '/api/billing/change-tier',
    'export-charge': '/api/billing/export-charge',
    'attach-pm': '/api/billing/payment-methods',
    'preview-proration': '/api/billing/preview-proration',
    cancel: '/api/billing/cancel',
    resume: '/api/billing/resume',
  };

  const targetPath = routeMap[action];
  if (!targetPath) {
    return NextResponse.json({ ok: false, error: `Unsupported billing action: ${action}` }, { status: 400 });
  }

  return forwardToCeruleaApis(req, targetPath, {
    method: 'POST',
    accessToken: session?.accessToken,
    deviceId: session?.deviceId,
    body: JSON.stringify(body.payload ?? body),
  });
}
