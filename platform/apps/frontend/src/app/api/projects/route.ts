import { NextResponse } from 'next/server';
import { db } from '@/db/client';
import { projects, workspaces } from '@/db/schema';
import { eq, and, like, desc } from 'drizzle-orm';
import slugifyLib from 'slugify';
import { getSession } from '@/lib/auth';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';

export const dynamic = 'force-dynamic';

function slugify(input: string) {
  return slugifyLib(input, { lower: true, strict: true, trim: true });
}

// GET /api/projects?q=&limit=&offset=
export async function GET(req: Request) {
  try {
    const auth = req.headers.get('authorization');
    if (auth) {
      const proxied = await proxyToCeruleaApis('/api/projects', {
        method: 'GET',
        headers: { Authorization: auth },
      });
      if (proxied.proxied) {
        return NextResponse.json(proxied.data, { status: proxied.status ?? 200 });
      }
    }
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }
    const userId = session.user.id;

    const { searchParams } = new URL(req.url);
    const q = searchParams.get('q') || '';
    const limit = Math.min(parseInt(searchParams.get('limit') || '50', 10), 200);
    const offset = parseInt(searchParams.get('offset') || '0', 10);

    const nameLike = q ? `%${q}%` : null;

    let rows;
    if (nameLike) {
      rows = await db
        .select()
        .from(projects)
        .where(and(eq(projects.userId as any, userId), like(projects.name as any, nameLike)))
        .limit(limit)
        .offset(offset)
        .orderBy(desc(projects.createdAt as any));
    } else {
      rows = await db
        .select()
        .from(projects)
        .where(eq(projects.userId as any, userId))
        .limit(limit)
        .offset(offset)
        .orderBy(desc(projects.createdAt as any));
    }

    const data = rows.map((r: any) => {
      let bp: any = r.blueprint;
      if (typeof bp === 'string') {
        try { bp = JSON.parse(bp); } catch { bp = null; }
      }
      let schemaObj: any = r.schemaJson;
      if (typeof schemaObj === 'string') {
        try { schemaObj = JSON.parse(schemaObj); } catch { schemaObj = null; }
      }
      let econObj: any = r.economics;
      if (typeof econObj === 'string') {
        try { econObj = JSON.parse(econObj); } catch { econObj = null; }
      }

      const currentStep =
        typeof bp?.lastStep === 'number' && Number.isFinite(bp.lastStep)
          ? Math.max(0, Math.min(5, bp.lastStep))
          : r.status === 'active'
          ? 5
          : econObj && Object.keys(econObj).length > 0
          ? 3
          : Array.isArray(schemaObj?.entities) && schemaObj.entities.length > 0
          ? 2
          : 1;

      return {
        id: r.id,
        name: r.name,
        slug: r.slug,
        description: r.description,
        projectType: r.projectType,
        workspaceId: r.workspaceId,
        status: r.status ?? 'draft',
        legacyMode: r.legacyMode ?? 'none',
        currentStep,
        blueprint: bp,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
    });

    return NextResponse.json({ ok: true, projects: data });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}

// POST /api/projects
export async function POST(req: Request) {
  try {
    const auth = req.headers.get('authorization');
    if (auth) {
      const raw = await req.text();
      const proxied = await proxyToCeruleaApis('/api/projects', {
        method: 'POST',
        headers: { Authorization: auth },
        body: raw,
      });
      if (proxied.proxied) {
        return NextResponse.json(proxied.data, { status: proxied.status ?? 201 });
      }
    }
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }
    const userId = session.user.id;

    const body = await req.json();

    const name: string = (body?.name || '').trim();
    if (!name) {
      return NextResponse.json({ ok: false, error: 'name is required' }, { status: 400 });
    }

    const projectType = String(body?.projectType || '').trim();
    if (projectType !== 'dapp' && projectType !== 'blockchain') {
      return NextResponse.json(
        { ok: false, error: "projectType must be 'dapp' or 'blockchain'" },
        { status: 400 }
      );
    }

    const templateIds: string[] = Array.isArray(body?.templateIds) ? body.templateIds : [];

    let workspaceId: string | null = body?.workspaceId ?? null;
    if (workspaceId) {
      const ws = await db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id as any, workspaceId));
      if (ws.length === 0) workspaceId = null;
    }

    let slug: string = (body?.slug && String(body.slug).trim()) || slugify(name);
    let candidate = slug;
    let n = 2;
    while (true) {
      const existing = await db.select({ id: projects.id }).from(projects).where(eq(projects.slug as any, candidate));
      if (existing.length === 0) { slug = candidate; break; }
      candidate = `${slug}-${n++}`;
    }

    const id =
      (body?.id && String(body.id)) ||
      (globalThis.crypto?.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`);

    const createdBlueprint = { modules: [], graph: { nodes: [], edges: [] } };

    await db.insert(projects).values({
      id,
      name,
      slug,
      description: body?.description ?? null,
      projectType,
      workspaceId,
      userId,
      selectedTemplateIds: JSON.stringify(templateIds) as any,
      blueprint: JSON.stringify(createdBlueprint) as any,
      status: (body?.status ?? 'draft') as any,
      legacyMode: (body?.legacyMode ?? 'none') as any,
    });

    return NextResponse.json({ ok: true, id });
  } catch (err: any) {
    console.error('POST /api/projects failed:', err);
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
