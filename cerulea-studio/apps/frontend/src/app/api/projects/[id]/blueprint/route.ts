export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { db } from '@/db/client';
import { projects } from '@/db/schema';
import { eq, and } from 'drizzle-orm';
import { getSession } from '@/lib/auth';

async function getOwnedProject(projectId: string, userId: string) {
  const [row] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id as any, projectId), eq(projects.userId as any, userId)))
    .limit(1);
  return row ?? null;
}

function getApiBase(): string {
  return (process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');
}

function extractModulePayload(body: any): { moduleIds: string[]; params: Record<string, Record<string, unknown>> } {
  const ids = new Set<string>();
  const moduleParams: Record<string, Record<string, unknown>> = {};

  if (Array.isArray(body?.moduleIds)) {
    for (const id of body.moduleIds) {
      if (typeof id === 'string' && id.trim()) ids.add(id.trim());
    }
  }
  if (Array.isArray(body?.modules)) {
    for (const m of body.modules) {
      const id = typeof m === 'string' ? m : m?.moduleId ?? m?.id;
      if (typeof id === 'string' && id.trim()) {
        ids.add(id.trim());
        if (m && typeof m === 'object' && m.params && typeof m.params === 'object') {
          moduleParams[id.trim()] = m.params;
        }
      }
    }
  }
  if (Array.isArray(body?.nodes)) {
    for (const n of body.nodes) {
      const id = n?.data?.moduleId ?? n?.moduleId ?? n?.data?.id ?? n?.id;
      if (typeof id === 'string' && id.trim()) {
        ids.add(id.trim());
        if (n?.data?.params && typeof n.data.params === 'object') {
          moduleParams[id.trim()] = n.data.params;
        }
      }
    }
  }

  return { moduleIds: Array.from(ids), params: moduleParams };
}

export async function GET(req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session?.user?.id) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const row = await getOwnedProject(params.id, session.user.id);
    if (!row) return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404 });

    let blueprint: any = (row as any).blueprint ?? null;
    if (typeof blueprint === 'string') {
      try { blueprint = JSON.parse(blueprint); } catch { /* keep raw */ }
    }

    let installedModules: unknown[] | null = null;
    const apiBase = getApiBase();
    if (apiBase) {
      try {
        const res = await fetch(`${apiBase}/v1/projects/${params.id}/modules`, { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          installedModules = Array.isArray(json?.items) ? json.items : null;
        }
      } catch { /* leave null if api unreachable */ }
    }

    return NextResponse.json({ ok: true, blueprint, installedModules });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session?.user?.id) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

    const row = await getOwnedProject(params.id, session.user.id);
    if (!row) return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404 });

    const body = await req.json();
    let existingBp: Record<string, any> = {};
    if (typeof (row as any).blueprint === 'string') {
      try { existingBp = JSON.parse((row as any).blueprint) ?? {}; } catch { existingBp = {}; }
    } else if ((row as any).blueprint && typeof (row as any).blueprint === 'object') {
      existingBp = (row as any).blueprint;
    }
    // Preserve Step 1 metadata (chainDetails, dappDetails, templateId) when Step 2 saves graph/modules.
    const mergedBlueprint = {
      ...(existingBp.chainDetails ? { chainDetails: existingBp.chainDetails } : {}),
      ...(existingBp.dappDetails ? { dappDetails: existingBp.dappDetails } : {}),
      ...(existingBp.templateId ? { templateId: existingBp.templateId } : {}),
      ...body,
    };
    await db
      .update(projects)
      .set({ blueprint: JSON.stringify(mergedBlueprint) as any })
      .where(eq(projects.id as any, params.id));

    let syncedModules: { ok: boolean; installed?: string[]; error?: string } | null = null;
    const apiBase = getApiBase();
    const { moduleIds, params: moduleParams } = extractModulePayload(body);

    if (apiBase && moduleIds.length > 0) {
      try {
        const res = await fetch(`${apiBase}/v1/projects/${params.id}/modules`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            moduleIds,
            params: moduleParams,
            actor: session.user.email || session.user.id,
          }),
        });
        const json = await res.json();
        syncedModules = res.ok
          ? { ok: true, installed: json.installed ?? moduleIds }
          : { ok: false, error: json.error ?? 'Failed to sync modules' };
      } catch (e: any) {
        syncedModules = { ok: false, error: e?.message ?? 'API unreachable' };
      }
    }

    return NextResponse.json({ ok: true, syncedModules });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
