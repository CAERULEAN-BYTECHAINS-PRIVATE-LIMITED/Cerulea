import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { getSession } from '@/lib/auth';
import { proxyToCeruleaApis } from '@/lib/cerulea-apis';
import { runCeruleaBridge, toBridgePosixPath } from '@/lib/chain-bridge';
import { validateBlueprintDocument } from '@/lib/blueprint-schema';
import { BlueprintConversionError, studioToChainBlueprint } from '@/lib/studio-to-chain-blueprint';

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
        { ok: false, error: 'CERULEA_NODE_RPC_URL is not set and no valid targetRpcUrl was provided.' },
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
    if (typeof row.blueprintHash !== 'string' || !/^[0-9a-f]{64}$/i.test(row.blueprintHash)) {
      return NextResponse.json({ ok: false, error: 'The saved Blueprint content address is missing.' }, { status: 422 });
    }

    const buildState = typeof row.buildStateJson === 'string'
      ? JSON.parse(row.buildStateJson)
      : row.buildStateJson && typeof row.buildStateJson === 'object' ? row.buildStateJson : {};
    const configuredSubstrate = typeof buildState.substrate === 'string'
      ? buildState.substrate
      : buildState.substrate?.target;
    const substrate = configuredSubstrate ?? 'native';
    if (!['native', 'wasm', 'evm'].includes(substrate)) {
      return NextResponse.json({ ok: false, error: 'Saved substrate selection must be native, wasm, or evm.' }, { status: 422 });
    }

    let existingBlueprint: Record<string, any> = {};
    try {
      existingBlueprint =
        typeof row.blueprintJson === 'string'
          ? JSON.parse(row.blueprintJson)
          : row.blueprintJson && typeof row.blueprintJson === 'object'
            ? row.blueprintJson
            : {};
    } catch {}
    const faults = validateBlueprintDocument(existingBlueprint);
    if (faults.length > 0) {
      return NextResponse.json(
        { ok: false, error: 'Saved Blueprint has validation faults.', faults },
        { status: 422 }
      );
    }
    if (!Array.isArray(existingBlueprint.collections) || existingBlueprint.collections.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: 'No collections found in the saved Blueprint. Add a collection in Step 3 (Data Schema) first.',
        },
        { status: 400 }
      );
    }

    const CANONICAL_KEYS = [
      'schemaVersion',
      'types',
      'collections',
      'identities',
      'permissions',
      'rules',
      'actions',
      'workflows',
      'events',
      'views',
      'integrations',
      'governance',
      'economics',
    ] as const;
    const canonicalBlueprint: Record<string, any> = {};
    for (const key of CANONICAL_KEYS) {
      if (key in existingBlueprint) canonicalBlueprint[key] = existingBlueprint[key];
    }

    const chainBlueprint = studioToChainBlueprint(canonicalBlueprint, {
      name: String(row.name || row.slug || resolvedProjectId),
      summary: String(row.description || row.name || row.slug || resolvedProjectId),
      owner: String(row.ownerId || session.user.id),
      revision: Number(row.blueprintVersion || 1),
    });
    tempPath = path.join(os.tmpdir(), `cerulea-bp-${Date.now()}.json`);
    await fs.writeFile(tempPath, JSON.stringify(chainBlueprint), 'utf8');
    const inputArg = toBridgePosixPath(tempPath);

    const { parsed, stderr } = await runCeruleaBridge([
      'install-blueprint',
      '--rpc',
      rpcUrl,
      '--input',
      inputArg,
      '--substrate',
      substrate,
    ]);

    if (resolvedProjectId && parsed?.deploymentId) {
      let genesisHash: string | undefined;
      try {
        const gRes = await fetch(rpcUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'chain_getBlockHash', params: [0] }),
          signal: AbortSignal.timeout(2000),
        });
        if (gRes.ok) {
          const gJson = (await gRes.json()) as { result?: unknown };
          if (typeof gJson.result === 'string' && /^0x[0-9a-fA-F]{64}$/.test(gJson.result)) {
            genesisHash = gJson.result;
          }
        }
      } catch {
        // Leave genesisHash unset if the RPC does not respond
      }

      const saved = await proxyToCeruleaApis(
        `/api/projects/${encodeURIComponent(resolvedProjectId)}/build-state`,
        {
          method: 'PUT',
          headers: authHeaders,
          body: JSON.stringify({
            expectedVersion: Number(row.blueprintVersion || 1),
            chainDeployment: {
              status: 'active',
              substrate,
              rpcUrl,
              deploymentId: parsed.deploymentId,
              txHash: parsed.txHash,
              ...(genesisHash ? { genesisHash } : {}),
              sourceBlueprintHash: row.blueprintHash,
              sourceBlueprintVersion: row.blueprintVersion,
            },
          }),
        }
      );
      if (!saved.ok) {
        return NextResponse.json(
          {
            ok: false,
            error: 'The transaction was finalized, but the deployment reference could not be saved to project build state.',
            deploymentId: parsed.deploymentId,
            txHash: parsed.txHash,
            projectId: resolvedProjectId,
          },
          { status: saved.status === 409 ? 409 : 502 }
        );
      }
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
      { ok: false, error: err?.stderr || err?.message || 'Blueprint installation failed', path: err instanceof BlueprintConversionError ? err.path : undefined },
      { status: err instanceof BlueprintConversionError ? 422 : 500 }
    );
  } finally {
    if (tempPath) {
      await fs.unlink(tempPath).catch(() => {});
    }
  }
}
