export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import fs from 'fs/promises';
import path from 'path';
import { db } from '@/db/client';
import { projects, drafts, smartContracts, aiThreads, apiKeys, apiRequests } from '@/db/schema';
import { eq, and } from 'drizzle-orm';
import { getSession } from '@/lib/auth';

function parseJsonSafe(val: unknown): any {
  if (typeof val !== 'string') return val ?? null;
  try {
    return JSON.parse(val);
  } catch {
    return null;
  }
}

function inferCurrentStep(row: any): number {
  const bp = parseJsonSafe(row?.blueprint);
  if (typeof bp?.lastStep === 'number' && Number.isFinite(bp.lastStep)) {
    return Math.max(0, Math.min(5, bp.lastStep));
  }
  if (row?.status === 'active') return 5;
  const econ = parseJsonSafe(row?.economics);
  if (econ && Object.keys(econ).length > 0) return 3;
  const schema = parseJsonSafe(row?.schemaJson);
  if (Array.isArray(schema?.entities) && schema.entities.length > 0) return 2;
  // Project exists past Step 1 Foundation -> default to Step 2 (index 1)
  return 1;
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const session = await getSession();
    if (!session?.user?.id) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const [row] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id as any, id), eq(projects.userId as any, session.user.id)))
      .limit(1);

    if (!row) return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404 });

    return NextResponse.json({
      ok: true,
      project: {
        id: (row as any).id,
        name: (row as any).name,
        slug: (row as any).slug,
        description: (row as any).description,
        projectType: (row as any).projectType,
        status: (row as any).status ?? 'draft',
        legacyMode: (row as any).legacyMode ?? 'none',
        blueprint: parseJsonSafe((row as any).blueprint),
        schemaJson: parseJsonSafe((row as any).schemaJson),
        logicJson: parseJsonSafe((row as any).logicJson),
        economics: parseJsonSafe((row as any).economics),
        currentStep: inferCurrentStep(row),
        createdAt: (row as any).createdAt,
        updatedAt: (row as any).updatedAt,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const session = await getSession();
    if (!session?.user?.id) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const [row] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id as any, id), eq(projects.userId as any, session.user.id)))
      .limit(1);

    if (!row) return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404 });

    const body = await req.json();
    const bp = parseJsonSafe((row as any).blueprint) || {};
    if (typeof body?.lastStep === 'number' && Number.isFinite(body.lastStep)) {
      bp.lastStep = Math.max(0, Math.min(5, Math.floor(body.lastStep)));
    }

    await db
      .update(projects)
      .set({ blueprint: JSON.stringify(bp) as any })
      .where(eq(projects.id as any, id));

    return NextResponse.json({ ok: true, currentStep: inferCurrentStep({ ...(row as any), blueprint: bp }) });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const session = await getSession();
    if (!session?.user?.id) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const [existing] = await db
      .select({ id: projects.id, slug: projects.slug })
      .from(projects)
      .where(and(eq(projects.id as any, id), eq(projects.userId as any, session.user.id)))
      .limit(1);

    if (!existing) return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404 });

    await db.delete(drafts).where(eq(drafts.projectId as any, id));
    await db.delete(smartContracts).where(eq(smartContracts.projectId as any, id));
    await db.update(aiThreads).set({ projectId: null as any }).where(eq(aiThreads.projectId as any, id));
    await db.update(apiKeys).set({ projectId: null as any }).where(eq(apiKeys.projectId as any, id));
    await db.update(apiRequests).set({ projectId: null as any }).where(eq(apiRequests.projectId as any, id));
    await db.delete(projects).where(and(eq(projects.id as any, id), eq(projects.userId as any, session.user.id)));

    if ((existing as any).slug) {
      const privDir = path.join(process.cwd(), '.data', 'private-chains', String((existing as any).slug));
      await fs.rm(privDir, { recursive: true, force: true }).catch(() => {});
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
