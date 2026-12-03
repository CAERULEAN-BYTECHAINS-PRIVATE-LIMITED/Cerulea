export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { db } from '@/db/client';
import { projects } from '@/db/schema';
import { eq, and } from 'drizzle-orm';
import { getSession } from '@/lib/auth';
import { validateBlueprintContract } from '@/lib/blueprint-contract';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';

async function getOwnedProject(projectId: string, userId: string) {
  const [row] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id as any, projectId), eq(projects.userId as any, userId)))
    .limit(1);
  return row ?? null;
}

export async function GET(req: Request, { params }: { params: { id: string } }) {
  try {
    const auth = req.headers.get('authorization');
    if (auth) {
      const proxied = await proxyToCeruleaApis(`/api/projects/${params.id}/blueprint`, {
        method: 'GET',
        headers: { Authorization: auth },
      });
      if (proxied.proxied) {
        return NextResponse.json(proxied.data, { status: proxied.status ?? 200 });
      }
    }
    const session = await getSession();
    if (!session?.user?.id) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const row = await getOwnedProject(params.id, session.user.id);
    if (!row) return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404 });

    let blueprint: any = (row as any).blueprint ?? null;
    if (typeof blueprint === 'string') {
      try { blueprint = JSON.parse(blueprint); } catch { /* keep raw */ }
    }

    return NextResponse.json({ ok: true, blueprint });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const rawBody = await req.text();
    const auth = req.headers.get('authorization');
    if (auth) {
      const proxied = await proxyToCeruleaApis(`/api/projects/${params.id}/blueprint`, {
        method: 'PATCH',
        headers: { Authorization: auth },
        body: rawBody,
      });
      if (proxied.proxied) {
        return NextResponse.json(proxied.data, { status: proxied.status ?? 200 });
      }
    }
    const session = await getSession();
    if (!session?.user?.id) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const row = await getOwnedProject(params.id, session.user.id);
    if (!row) return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404 });

    const body = JSON.parse(rawBody || '{}');
    const diagnostics = validateBlueprintContract(body);
    if (diagnostics.length > 0) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Blueprint failed canonical contract validation.',
          diagnostics,
        },
        { status: 400 }
      );
    }
    await db.update(projects).set({ blueprint: JSON.stringify(body) as any }).where(eq(projects.id as any, params.id));

    return NextResponse.json({ ok: true, diagnostics: [] });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
