export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { projects } from '@/db/schema';
import { getSession } from '@/lib/auth';
import { logAudit } from '@/lib/audit';

function extractModuleIds(blueprint: any): string[] {
  const ids = new Set<string>();
  if (Array.isArray(blueprint?.moduleIds)) {
    for (const id of blueprint.moduleIds) {
      if (typeof id === 'string' && id.trim()) ids.add(id.trim());
    }
  }
  if (Array.isArray(blueprint?.modules)) {
    for (const m of blueprint.modules) {
      const id = typeof m === 'string' ? m : m?.moduleId ?? m?.id;
      if (typeof id === 'string' && id.trim()) ids.add(id.trim());
    }
  }
  if (Array.isArray(blueprint?.graph?.nodes)) {
    for (const n of blueprint.graph.nodes) {
      const id = n?.data?.moduleId ?? n?.moduleId;
      if (typeof id === 'string' && id.trim()) ids.add(id.trim());
    }
  }
  return Array.from(ids);
}

async function probeChainHeight(rpcUrl: string): Promise<number | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3_000);
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'chain_getHeader', params: [] }),
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = await res.json();
    const hex = json?.result?.number;
    return typeof hex === 'string' ? parseInt(hex, 16) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const deployId = `dep-${randomUUID().slice(0, 8).toUpperCase()}`;
  const logs: string[] = [`INITIALIZING DEPLOYMENT: ${deployId}`];

  try {
    const session = await getSession();
    if (!session?.user?.id) {
      return NextResponse.json({ ok: false, error: 'Unauthorized', deployId, logs }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));

    const [row] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id as any, params.id), eq(projects.userId as any, session.user.id)))
      .limit(1);

    if (!row) {
      return NextResponse.json({ ok: false, error: 'Project not found', deployId, logs }, { status: 404 });
    }

    logs.push(`> Project: ${row.name} (${row.projectType})`);

    let blueprint: any = null;
    if (row.blueprint) {
      try {
        blueprint = typeof row.blueprint === 'string' ? JSON.parse(row.blueprint) : row.blueprint;
      } catch {
        blueprint = null;
      }
    }

    const moduleIds = extractModuleIds(blueprint);
    const bodyModuleIds: string[] = Array.isArray(body?.moduleIds)
      ? body.moduleIds.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
      : [];
    const effectiveModuleIds = moduleIds.length > 0 ? moduleIds : bodyModuleIds;

    if (effectiveModuleIds.length === 0) {
      logs.push('> ERROR: No modules found in Blueprint. Add at least one module in Step 2.');
      return NextResponse.json(
        { ok: false, code: 'BLUEPRINT_EMPTY', error: 'No modules found in Blueprint.', deployId, logs },
        { status: 400 }
      );
    }

    logs.push(`> Blueprint validated: ${effectiveModuleIds.length} module(s) selected.`);

    // Check schema entities persisted in frontend DB
    let entityCount = 0;
    if (row.schemaJson) {
      try {
        const sc = typeof row.schemaJson === 'string' ? JSON.parse(row.schemaJson) : row.schemaJson;
        entityCount = Array.isArray(sc?.entities) ? sc.entities.length : 0;
      } catch { /* ignore */ }
    }
    logs.push(`> Data schema persisted: ${entityCount} entity collection(s).`);

    // Sync & validate modules against apps/api (271 specs + Rust crate mapping + SQLite persistence)
    const apiBase = (process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');
    let installedModules: string[] = [];
    if (!apiBase) {
      logs.push('> ERROR: API_URL is not set.');
      return NextResponse.json(
        { ok: false, code: 'API_URL_MISSING', error: 'API_URL is not set.', deployId, logs },
        { status: 500 }
      );
    }

    const syncRes = await fetch(`${apiBase}/v1/projects/${params.id}/modules`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        moduleIds: effectiveModuleIds,
        actor: session.user.email || session.user.id,
      }),
    });
    const syncJson = await syncRes.json().catch(() => ({}));
    if (!syncRes.ok) {
      logs.push(`> ERROR [MODULE_SYNC_FAILED]: ${syncJson?.error ?? 'Failed to register modules with Cerulea API.'}`);
      return NextResponse.json(
        {
          ok: false,
          code: 'MODULE_SYNC_FAILED',
          error: syncJson?.error ?? 'Failed to register modules with Cerulea API.',
          missingIds: syncJson?.missingIds,
          deployId,
          logs,
        },
        { status: syncRes.status }
      );
    }
    installedModules = Array.isArray(syncJson?.installed) ? syncJson.installed : effectiveModuleIds;
    logs.push(`> Modules persisted in Cerulea API (${installedModules.length}): ${installedModules.join(', ')}`);

    // Probe live chain RPC if configured
    const rpcUrl = process.env.RPC_HTTP_PUBLIC || process.env.NEXT_PUBLIC_RPC_HTTP_PUBLIC || '';
    let chainHeight: number | null = null;
    if (rpcUrl) {
      chainHeight = await probeChainHeight(rpcUrl);
      if (chainHeight !== null) {
        logs.push(`> Connected chain RPC reachable (head block #${chainHeight}).`);
      } else {
        logs.push('> WARN: Configured chain RPC did not respond; deployment recorded in control plane only.');
      }
    } else {
      logs.push('> INFO: No chain RPC configured; deployment recorded in control plane only.');
    }

    // Mark project active in frontend SQLite
    const nowIso = new Date().toISOString().split('.')[0] + 'Z';
    await db
      .update(projects)
      .set({ status: 'active', updatedAt: nowIso } as any)
      .where(eq(projects.id as any, params.id));

    await logAudit({
      userId: session.user.id,
      actorEmail: session.user.email ?? undefined,
      action: 'project.deploy',
      resource: 'project',
      resourceId: params.id,
      status: 'success',
      metadata: { deployId, installedModules, chainHeight },
    });

    logs.push(`✓ Control-plane deployment ${deployId} complete (status: active).`);

    return NextResponse.json({
      ok: true,
      deployId,
      status: 'active',
      installedModules,
      entityCount,
      chainHeight,
      logs,
    });
  } catch (err: any) {
    logs.push(`> ERROR [DEPLOY_FAILED]: ${err?.message ?? String(err)}`);
    return NextResponse.json(
      { ok: false, code: 'DEPLOY_FAILED', error: err?.message ?? String(err), deployId, logs },
      { status: 500 }
    );
  }
}
