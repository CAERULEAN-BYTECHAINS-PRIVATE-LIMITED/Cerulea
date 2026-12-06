import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { getSession } from '@/lib/auth';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';
import { runCeruleaBridge, toBridgePosixPath } from '@/lib/chain-bridge';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.user?.id || !session?.accessToken) {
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
    const envRpc = process.env.CERULEA_NODE_RPC_URL?.trim();
    const rpcUrl = /^https?:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(requestedRpc)
      ? requestedRpc
      : envRpc;
    if (!rpcUrl) {
      return NextResponse.json(
        { ok: false, error: 'CERULEA_NODE_RPC_URL is not configured and no valid targetRpcUrl was provided.' },
        { status: 503 }
      );
    }

    const authHeaders = {
      Authorization: `Bearer ${session.accessToken}`,
      'x-cerulea-device': session.deviceId || 'web-browser',
    };
    const projectRes = await proxyToCeruleaApis<{ ok?: boolean; project?: any; error?: any }>(
      `/api/projects/${encodeURIComponent(resolvedProjectId)}`,
      { method: 'GET', headers: authHeaders }
    );
    if (!projectRes.proxied) {
      return NextResponse.json(
        { ok: false, error: projectRes.error || 'Cerulea APIs unreachable' },
        { status: projectRes.status }
      );
    }
    const row = projectRes.data?.project;
    if (!projectRes.ok || !row) {
      return NextResponse.json({ ok: false, error: 'Project not found.' }, { status: projectRes.status === 404 ? 404 : projectRes.status });
    }

    let projectName = String(row.name || body?.projectName || body?.slug || 'Cerulea App');
    let summary = String(body?.summary || '');
    let entities: any[] = Array.isArray(body?.entities) ? body.entities : [];
    let existingBlueprint: Record<string, any> = {};
    try {
      existingBlueprint =
        typeof row.blueprintJson === 'string'
          ? JSON.parse(row.blueprintJson)
          : row.blueprintJson && typeof row.blueprintJson === 'object'
            ? row.blueprintJson
            : {};
    } catch {}
    if (entities.length === 0 && Array.isArray(existingBlueprint?.entities)) {
      entities = existingBlueprint.entities;
    }
    if (!summary && typeof existingBlueprint?.summary === 'string') {
      summary = existingBlueprint.summary;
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
      await proxyToCeruleaApis(
        `/api/projects/${encodeURIComponent(resolvedProjectId)}/blueprint`,
        {
          method: 'PATCH',
          headers: authHeaders,
          body: JSON.stringify({
            expectedVersion: Number(row.blueprintVersion || 1),
            cause: 'Blueprint installed on-chain',
            authorKind: 'system',
            blueprint: {
              ...existingBlueprint,
              status: 'active',
              rpcUrl,
              deploymentId: parsed.deploymentId,
              txHash: parsed.txHash,
              collections: parsed.collections || [],
              actions: parsed.actions || [],
            },
          }),
        }
      );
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
