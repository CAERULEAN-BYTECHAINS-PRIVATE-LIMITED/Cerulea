import { NextResponse } from 'next/server';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const action = url.searchParams.get('action') || 'summary';
  const auth = req.headers.get('authorization');
  const headers: Record<string, string> = auth ? { Authorization: auth } : {};

  if (action === 'add-ons') {
    const proxied = await proxyToCeruleaApis('/api/billing/add-ons', { method: 'GET', headers });
    if (proxied.proxied) return NextResponse.json(proxied.data, { status: proxied.status ?? 200 });
    return NextResponse.json({
      ok: true,
      addOns: [
        { id: 'addon-extra-nodes', name: 'Dedicated Validator Node', priceUsd: 250, billing: 'monthly' },
        { id: 'addon-archive-storage', name: 'Archive Snapshot Storage (1 TB)', priceUsd: 120, billing: 'monthly' },
        { id: 'addon-priority-sla', name: 'Priority 24/7 SLA', priceUsd: 400, billing: 'monthly' },
      ],
    });
  }

  if (action === 'payment-methods') {
    const proxied = await proxyToCeruleaApis('/api/billing/payment-methods', { method: 'GET', headers });
    if (proxied.proxied) return NextResponse.json(proxied.data, { status: proxied.status ?? 200 });
    return NextResponse.json({ ok: true, paymentMethods: [] });
  }

  if (action === 'invoice-document') {
    const id = url.searchParams.get('id') || '';
    const proxied = await proxyToCeruleaApis(`/api/billing/invoices/${encodeURIComponent(id)}/document`, { method: 'GET', headers });
    if (proxied.proxied) return NextResponse.json(proxied.data, { status: proxied.status ?? 200 });
    return NextResponse.json({ ok: false, error: 'Invoice unavailable' }, { status: 404 });
  }

  const [subRes, entRes] = await Promise.all([
    proxyToCeruleaApis('/api/subscriptions', { method: 'GET', headers }),
    proxyToCeruleaApis('/api/entitlements', { method: 'GET', headers }),
  ]);

  return NextResponse.json({
    ok: true,
    subscription: subRes.proxied ? subRes.data : null,
    entitlements: entRes.proxied ? entRes.data : null,
  });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const auth = req.headers.get('authorization');
  const headers: Record<string, string> = auth ? { Authorization: auth } : {};
  const action = String(body?.action || '');

  const routeMap: Record<string, string> = {
    checkout: '/api/billing/checkout',
    'change-tier': '/api/billing/change-tier',
    'export-charge': '/api/billing/export-charge',
    'attach-pm': '/api/billing/payment-methods',
    'preview-proration': '/api/billing/preview-proration',
  };

  const targetPath = routeMap[action];
  if (targetPath) {
    const proxied = await proxyToCeruleaApis(targetPath, {
      method: 'POST',
      headers,
      body: JSON.stringify(body.payload ?? body),
    });
    if (proxied.proxied) {
      return NextResponse.json(proxied.data, { status: proxied.status ?? 200 });
    }
  }

  return NextResponse.json({ ok: true, action, recordedAt: new Date().toISOString() });
}
