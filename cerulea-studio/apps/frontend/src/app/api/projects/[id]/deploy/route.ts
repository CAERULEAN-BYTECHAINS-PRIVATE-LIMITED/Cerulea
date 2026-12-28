export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db/client';
import { projects } from '@/db/schema';
import { getSession } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import {
  buildCanonicalBlueprintJson,
  fetchCanonicalBlueprintFromApi,
  grantRoleOnChain,
  installBlueprintOnChain,
} from '@/lib/chainBridge';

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
    let schemaEntities: Array<{ name?: string; id?: string; fields?: Array<{ name?: string; storage?: string; onChain?: boolean }> }> = [];
    if (row.schemaJson) {
      try {
        const sc = typeof row.schemaJson === 'string' ? JSON.parse(row.schemaJson) : row.schemaJson;
        if (Array.isArray(sc?.entities)) {
          schemaEntities = sc.entities;
          entityCount = sc.entities.length;
        }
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

    // Probe live chain RPC and submit signed Blueprint installation when reachable
    const rpcUrl = process.env.RPC_HTTP_PUBLIC || process.env.NEXT_PUBLIC_RPC_HTTP_PUBLIC || '';
    let chainHeight: number | null = null;
    let onChainInstall: {
      deploymentId: string;
      txHash: string;
      blockHash: string;
      blockNumber: number;
      submissionStatus: string;
    } | null = null;

        if (rpcUrl) {
      chainHeight = await probeChainHeight(rpcUrl);
      if (chainHeight !== null) {
        logs.push(`> Connected chain RPC reachable (head block #${chainHeight}).`);
      } else {
        logs.push('> WARN: Connected chain RPC did not respond; deployment will register in control plane only.');
      }
    } else {
      logs.push('> INFO: No chain RPC set; deployment will register in control plane only.');
    }

    // Build canonical v1.2.0 Blueprint and gate deployment on the 7-stage compiler (API-028..038)
    logs.push('> Compiling canonical Blueprint (cerulea-blueprint v1.2.0)...');
    const rawSlug = typeof (row as any).slug === 'string' ? (row as any).slug.trim() : '';
    const slugCandidates = rawSlug
      ? [
          rawSlug,
          row.projectType === 'dapp' ? `dapp-${rawSlug}` : `chain-${rawSlug}`,
        ]
      : [];
    let templateId =
      typeof blueprint?.templateId === 'string' && blueprint.templateId.trim()
        ? blueprint.templateId.trim()
        : typeof body?.templateId === 'string' && body.templateId.trim()
          ? body.templateId.trim()
          : null;

    let canonicalBlueprint: Record<string, unknown> | null = null;
    if (templateId) {
      const fetched = await fetchCanonicalBlueprintFromApi({
        apiBase,
        templateId,
        name: row.name,
        summary: row.description || `${row.name} deployed via Cerulea Studio`,
        owner: session.user.email || session.user.id,
        moduleIds: installedModules,
      });
      if (!fetched.ok) {
        logs.push(`> ERROR [BLUEPRINT_FETCH_FAILED]: ${fetched.error}`);
        return NextResponse.json(
          { ok: false, code: 'BLUEPRINT_FETCH_FAILED', error: fetched.error, deployId, logs },
          { status: 422 }
        );
      }
      canonicalBlueprint = fetched.blueprint;
      logs.push(
        `> Loaded full v1.2.0 Blueprint for template '${templateId}' (${(canonicalBlueprint.collections as unknown[])?.length ?? 0} collections, hash ${fetched.contentHash.slice(0, 12)}...).`
      );
    } else {
      for (const candidate of slugCandidates) {
        const fetched = await fetchCanonicalBlueprintFromApi({
          apiBase,
          templateId: candidate,
          name: row.name,
          summary: row.description || `${row.name} deployed via Cerulea Studio`,
          owner: session.user.email || session.user.id,
          moduleIds: installedModules,
        });
        if (fetched.ok) {
          templateId = candidate;
          canonicalBlueprint = fetched.blueprint;
          logs.push(
            `> Loaded full v1.2.0 Blueprint for template '${templateId}' (${(canonicalBlueprint.collections as unknown[])?.length ?? 0} collections, hash ${fetched.contentHash.slice(0, 12)}...).`
          );
          break;
        }
      }
      if (!canonicalBlueprint) {
        canonicalBlueprint = buildCanonicalBlueprintJson({
          name: row.name,
          summary: row.description || `${row.name} deployed via Cerulea Studio`,
          owner: session.user.email || session.user.id,
          moduleIds: installedModules,
        });
      }
    }

    const compileRes = await fetch(`${apiBase}/v1/blueprints/compile`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ blueprint: canonicalBlueprint, substrate: 'native' }),
    });
    const compileJson = await compileRes.json().catch(() => ({}));
    if (!compileRes.ok || compileJson?.ok !== true) {
      const firstErr = compileJson?.diagnostics?.[0]?.message ?? compileJson?.error ?? 'Compiler rejected Blueprint.';
      logs.push(`> ERROR [COMPILER_FAILED]: ${firstErr}`);
      return NextResponse.json(
        {
          ok: false,
          code: 'COMPILER_FAILED',
          error: firstErr,
          diagnostics: compileJson?.diagnostics ?? [],
          deployId,
          logs,
        },
        { status: 422 }
      );
    }
    const manifestHash = String(compileJson?.manifestHash ?? '');
    logs.push(
      `> 7-stage compiler passed (${compileJson?.accessManifests?.length ?? 0} Access Manifests, ${compileJson?.surface?.endpointCount ?? 0} surface endpoints, manifest ${manifestHash.slice(0, 12)}...).`
    );

    if (rpcUrl && chainHeight !== null) {
      logs.push('> Submitting signed Blueprint extrinsic via cerulea-api-bridge...');
      const installRes = await installBlueprintOnChain({
        projectId: params.id,
        rpcUrl,
        blueprint: canonicalBlueprint,
        substrate: 'native',
      });
      if (installRes.ok) {
        onChainInstall = {
          deploymentId: installRes.deploymentId,
          txHash: installRes.txHash,
          blockHash: installRes.blockHash,
          blockNumber: installRes.blockNumber,
          submissionStatus: installRes.submissionStatus,
        };
        logs.push(`> On-chain deployment finalized: ${installRes.deploymentId}`);
        logs.push(`> Finalized tx hash: ${installRes.txHash} (block #${installRes.blockNumber})`);

        // Seed the signer's initial role on-chain (SRS API-040)
        const declaredRoles = (canonicalBlueprint as any)?.identities?.roles;
        const initialRole =
          Array.isArray(declaredRoles) && declaredRoles.length > 0 && typeof declaredRoles[0]?.id === 'string'
            ? declaredRoles[0].id
            : 'owner';
        const roleRes = await grantRoleOnChain({
          rpcUrl,
          deploymentId: installRes.deploymentId,
          role: initialRole,
        });
        if (roleRes.ok) {
          logs.push(
            `> Seeded on-chain role '${roleRes.role}' for ${roleRes.account} (block #${roleRes.blockNumber}, tx ${roleRes.txHash.slice(0, 14)}...).`
          );
        } else {
          logs.push(`> WARN [ROLE_SEED_FAILED]: ${roleRes.error}`);
        }
      } else {
        const errLines = installRes.error
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        const detail =
          errLines.find((l) => /^Error:/i.test(l) || /^Caused by:/i.test(l)) ??
          errLines.at(-1) ??
          installRes.error;
        logs.push(`> WARN [ONCHAIN_INSTALL_SKIPPED]: ${detail}`);
      }
    }

    // Register deployment on live generated surface (/v1/surface/:deployId)
    // with Step 3 field storage flags + real on-chain deployment ID and RPC URL.
    let surfaceBasePath: string | null = null;
    const surfaceRes = await fetch(`${apiBase}/v1/surface/deployments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        deploymentId: deployId,
        projectId: params.id,
        blueprint: canonicalBlueprint,
        substrate: 'native',
        chainDeploymentId: onChainInstall?.deploymentId ?? null,
        rpcUrl: rpcUrl ?? null,
        schemaEntities,
      }),
    });
    const surfaceJson = await surfaceRes.json().catch(() => ({}));
    if (surfaceRes.ok && surfaceJson?.ok) {
      surfaceBasePath = String(surfaceJson.surfaceBasePath ?? `/v1/surface/${deployId}`);
      const routedCollections = Object.keys(surfaceJson.storageMap ?? {}).length;
      logs.push(`> Live generated surface active at ${surfaceBasePath} (${routedCollections} storage-mapped collection(s)).`);
    } else {
      logs.push(`> WARN [SURFACE_REGISTER_FAILED]: ${surfaceJson?.error ?? 'Failed to register surface.'}`);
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
      metadata: { deployId, installedModules, manifestHash, surfaceBasePath, chainHeight, onChainInstall },
    });

    logs.push(`✓ Control-plane deployment ${deployId} complete (status: active).`);

    return NextResponse.json({
      ok: true,
      deployId,
      status: 'active',
      installedModules,
      entityCount,
      manifestHash,
      surfaceBasePath,
      chainHeight,
      onChainInstall,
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
