export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { projects } from '@/db/schema';
import { getSession } from '@/lib/auth';
import { logAudit } from '@/lib/audit';

function getApiBase(): string {
  return (process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');
}

function stripSecretsForMirror(econ: Record<string, any>): Record<string, any> {
  const clone: Record<string, any> = {
    division: econ.division,
    profileId: econ.profileId,
    revenue: econ.revenue,
    payments: econ.payments && typeof econ.payments === 'object' ? { ...econ.payments } : econ.payments,
    assets: econ.assets,
    fees: econ.fees,
    compliance: econ.compliance && typeof econ.compliance === 'object' ? { ...econ.compliance } : econ.compliance,
    governance: econ.governance,
    credentials: econ.credentials,
    updatedAt: econ.updatedAt,
  };
  if (clone.payments && typeof clone.payments === 'object') {
    delete clone.payments.apiKey;
  }
  if (clone.compliance && typeof clone.compliance === 'object') {
    delete clone.compliance.apiKey;
  }
  return clone;
}

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const [row] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id as any, params.id), eq(projects.userId as any, session.user.id)))
      .limit(1);

    if (!row) {
      return NextResponse.json({ ok: false, error: 'Project not found' }, { status: 404 });
    }

    const apiBase = getApiBase();
    if (apiBase) {
      try {
        const res = await fetch(`${apiBase}/v1/projects/${encodeURIComponent(params.id)}/economics`, {
          cache: 'no-store',
        });
        const json = await res.json().catch(() => null);
        if (res.ok && json?.ok) {
          return NextResponse.json(json);
        }
      } catch {
        // Fall through to local mirror below
      }
    }

    let fallback: any = null;
    if ((row as any).economics) {
      try {
        fallback =
          typeof (row as any).economics === 'string'
            ? JSON.parse((row as any).economics)
            : (row as any).economics;
      } catch {
        fallback = null;
      }
    }

    return NextResponse.json({
      ok: true,
      projectId: params.id,
      configured: Boolean(fallback),
      ...(fallback && typeof fallback === 'object' ? stripSecretsForMirror(fallback) : {}),
      source: 'local_mirror',
    });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message ?? String(err) }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const [row] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id as any, params.id), eq(projects.userId as any, session.user.id)))
      .limit(1);

    if (!row) {
      return NextResponse.json({ ok: false, error: 'Project not found' }, { status: 404 });
    }

    const apiBase = getApiBase();
    if (!apiBase) {
      return NextResponse.json(
        { ok: false, code: 'API_URL_MISSING', error: 'API_URL is not set.' },
        { status: 500 },
      );
    }

    const body = await req.json().catch(() => ({}));
    const payload = {
      ...body,
      actor: session.user.email || session.user.id,
    };

    const apiRes = await fetch(`${apiBase}/v1/projects/${encodeURIComponent(params.id)}/economics`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const apiJson = await apiRes.json().catch(() => ({}));
    if (!apiRes.ok || apiJson?.ok !== true) {
      return NextResponse.json(apiJson, { status: apiRes.status || 400 });
    }

    // Mirror sanitized (secret-free) JSON into frontend `projects.economics` (STU-082)
    const sanitized = stripSecretsForMirror(apiJson);
    const nowIso = new Date().toISOString().split('.')[0] + 'Z';
    await db
      .update(projects)
      .set({ economics: JSON.stringify(sanitized), updatedAt: nowIso } as any)
      .where(eq(projects.id as any, params.id));

    await logAudit({
      userId: session.user.id,
      actorEmail: session.user.email ?? undefined,
      action: 'project.economics.update',
      resource: 'project',
      resourceId: params.id,
      status: 'success',
      metadata: {
        division: sanitized.division,
        profileId: sanitized.profileId,
        currency: sanitized.revenue?.currency,
        fiatProvider: sanitized.payments?.fiatProvider,
        kycProvider: sanitized.compliance?.kycProvider,
        storedSecrets: apiJson.storedSecrets ?? [],
      },
    });

    return NextResponse.json({
      ...apiJson,
      payments: sanitized.payments,
      compliance: sanitized.compliance,
    });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message ?? String(err) }, { status: 500 });
  }
}
