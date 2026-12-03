import { NextResponse } from 'next/server';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: { id: string } }) {
  const auth = req.headers.get('authorization');
  const proxied = await proxyToCeruleaApis(`/api/projects/${params.id}/integrations`, {
    method: 'GET',
    headers: auth ? { Authorization: auth } : {},
  });
  if (proxied.proxied) {
    return NextResponse.json(proxied.data, { status: proxied.status ?? 200 });
  }
  return NextResponse.json({ ok: true, integrations: [] }, { status: 200 });
}

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const body = await req.text();
  const auth = req.headers.get('authorization');
  const proxied = await proxyToCeruleaApis(`/api/projects/${params.id}/integrations`, {
    method: 'PUT',
    headers: auth ? { Authorization: auth } : {},
    body,
  });
  if (proxied.proxied) {
    return NextResponse.json(proxied.data, { status: proxied.status ?? 200 });
  }
  return NextResponse.json({ ok: true, integrations: JSON.parse(body || '{}').integrations ?? [] }, { status: 200 });
}

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  return PUT(req, { params });
}
