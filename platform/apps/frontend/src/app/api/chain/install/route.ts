import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { and, eq } from 'drizzle-orm';
import { getSession } from '@/lib/auth';
import { db } from '@/db/client';
import { projects } from '@/db/schema';
import { runCeruleaBridge, toBridgePosixPath } from '@/lib/chain-bridge';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  let tempPath: string | null = null;
  try {
    const body = await req.json();
    const resolvedProjectId = typeof body?.projectId === 'string' && body.projectId ? body.projectId : null;
    if (!resolvedProjectId) {
      return NextResponse.json(
        { ok: false, error: 'projectId is required to install a Studio Blueprint on-chain.' },
        { status: 400 }
      );
    }

    const requestedRpc = typeof body?.targetRpcUrl === 'string' ? body.targetRpcUrl.trim() : '';
    const rpcUrl =
      /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(requestedRpc)
        ? requestedRpc
        : process.env.CERULEA_NODE_RPC_URL || 'http://127.0.0.1:9944';
    let projectName = String(body?.projectName || body?.slug || '');
    let summary = String(body?.summary || '');
    let entities: any[] = Array.isArray(body?.entities) ? body.entities : [];
    let existingBlueprint: Record<string, any> = {};

    const [row] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id as any, resolvedProjectId), eq(projects.userId as any, session.user.id)))
      .limit(1);

    if (!row) {
      return NextResponse.json({ ok: false, error: 'Project not found.' }, { status: 404 });
    }

    projectName = (row as any).name || projectName || 'Cerulea App';
    summary = (row as any).description || summary;
    try {
      existingBlueprint =
        typeof (row as any).blueprint === 'string'
          ? JSON.parse((row as any).blueprint)
          : (row as any).blueprint && typeof (row as any).blueprint === 'object'
            ? (row as any).blueprint
            : {};
    } catch {}
    if ((row as any).schemaJson) {
      try {
        const parsedSchema =
          typeof (row as any).schemaJson === 'string'
            ? JSON.parse((row as any).schemaJson)
            : (row as any).schemaJson;
        if (Array.isArray(parsedSchema?.entities) && parsedSchema.entities.length > 0) {
          entities = parsedSchema.entities;
        }
      } catch {}
    }

    const payloadToWrite =
      body?.blueprint &&
      typeof body.blueprint === 'object' &&
      Array.isArray(body.blueprint.collections) &&
      body.blueprint.collections.length > 0
        ? body.blueprint
        : { name: projectName, summary, entities };

    if (!Array.isArray((payloadToWrite as any).collections) && entities.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: 'No entities found in your Studio project. Add at least one entity in Step 3 (Data Schema) first.',
        },
        { status: 400 }
      );
    }

    tempPath = path.join(os.tmpdir(), `cerulea-bp-${Date.now()}.json`);
    await fs.writeFile(tempPath, JSON.stringify(payloadToWrite), 'utf8');
    const inputArg = toBridgePosixPath(tempPath);

    const { parsed, stderr } = await runCeruleaBridge([
      'install-blueprint',
      '--rpc',
      rpcUrl,
      '--input',
      inputArg,
    ]);

    if (resolvedProjectId && parsed?.deploymentId) {
      await db
        .update(projects)
        .set({
          status: 'active',
          blueprint: JSON.stringify({
            ...existingBlueprint,
            rpcUrl,
            deploymentId: parsed.deploymentId,
            txHash: parsed.txHash,
            collections: parsed.collections || [],
            actions: parsed.actions || [],
          }),
        })
        .where(eq(projects.id as any, resolvedProjectId));
    }

    return NextResponse.json({
      ok: true,
      ...parsed,
      projectId: resolvedProjectId,
      projectSlug: row?.slug || null,
      stderr: stderr?.trim() || undefined,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.stderr || err?.message || 'Blueprint installation failed' },
      { status: 500 }
    );
  } finally {
    if (tempPath) {
      await fs.unlink(tempPath).catch(() => {});
    }
  }
}
