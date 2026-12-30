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
import { mergeOnChainSchemaEntitiesIntoBlueprint } from '@/lib/blueprintMerge';
import templatesSeed from '@/data/templates.seed.json';

function findSeedTemplateIdByTitle(name: string): string | null {
  const norm = name.trim().toLowerCase();
  if (!norm) return null;
  const list = Array.isArray(templatesSeed)
    ? (templatesSeed as Array<{ id?: string; title?: string }>)
    : (Object.values(templatesSeed as Record<string, any>).flat() as Array<{ id?: string; title?: string }>);
  const found = list.find(
    (t) => typeof t?.id === 'string' && typeof t?.title === 'string' && t.title.trim().toLowerCase() === norm,
  );
  return found?.id ?? null;
}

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
    const titleMatchedId = findSeedTemplateIdByTitle(row.name || '');
    const slugCandidates = Array.from(
      new Set(
        [
          titleMatchedId,
          rawSlug || null,
          rawSlug ? (row.projectType === 'dapp' ? `dapp-${rawSlug}` : `chain-${rawSlug}`) : null,
          rawSlug ? `ent-${rawSlug}` : null,
          rawSlug ? `govt-${rawSlug}` : null,
        ].filter((v): v is string => Boolean(v)),
      ),
    );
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

    // Merge Step 3 Data Schema entities that contain On-Chain fields into the
    // canonical Blueprint (`STU-060`, `STU-061`, `BLP-002`, `API-028`) so every
    // toggled field executes real on-chain transactions on the target chain.
    const merged = mergeOnChainSchemaEntitiesIntoBlueprint(canonicalBlueprint, schemaEntities as any);
    canonicalBlueprint = merged.blueprint;
    if (merged.mergedCollections.length > 0) {
      logs.push(
        `> Merged ${merged.mergedCollections.length} Step 3 On-Chain entity collection(s) into Blueprint: ${merged.mergedCollections.join(', ')}`
      );
    }

    // Wire Step 4 Economics / DCF governance profile into `canonicalBlueprint.governance` (STU-082)
    let savedEconomics: any = null;
    if ((row as any).economics) {
      try {
        savedEconomics =
          typeof (row as any).economics === 'string'
            ? JSON.parse((row as any).economics)
            : (row as any).economics;
      } catch {
        savedEconomics = null;
      }
    }
    if (!savedEconomics || !savedEconomics.governance) {
      try {
        const econRes = await fetch(`${apiBase}/v1/projects/${encodeURIComponent(params.id)}/economics`, {
          cache: 'no-store',
        });
        const econJson = await econRes.json().catch(() => null);
        if (econRes.ok && econJson?.ok && econJson?.configured) {
          savedEconomics = econJson;
        }
      } catch {
        /* ignore */
      }
    }
    if (savedEconomics?.governance) {
      const g = savedEconomics.governance;
      const existingGov = (canonicalBlueprint as any).governance ?? {};
      const existingAuthority = existingGov.authority ?? {};
      const existingRoles: string[] =
        Array.isArray(existingAuthority.roles) && existingAuthority.roles.length > 0
          ? existingAuthority.roles
          : ['owner'];
      const votingPeriodMs = Math.max(1, Number(g.votingPeriodDays ?? 5)) * 86_400_000;
      const constitutionalDelayMs = Math.max(1, Number(g.constitutionalDelayHours ?? 72)) * 3_600_000;
      const minimumVoters = Math.max(1, Number(g.minimumVoters ?? 1));
      const thresholds = g.classThresholds ?? { Routine: 51, Financial: 67, Structural: 80, Constitutional: 90 };

      (canonicalBlueprint as any).governance = {
        ...existingGov,
        authority: {
          ...existingAuthority,
          roles: existingRoles,
          threshold_percent: Number(thresholds.Financial ?? 67),
          minimum_voters: minimumVoters,
          multi_org: g.multiOrg ? (existingAuthority.multi_org ?? { required_orgs: 2 }) : null,
        },
        quorum: [
          { class: 'Routine', threshold_percent: Number(thresholds.Routine ?? 51), minimum_voters: minimumVoters, delay_millis: 0 },
          { class: 'Financial', threshold_percent: Number(thresholds.Financial ?? 67), minimum_voters: minimumVoters, delay_millis: 0 },
          { class: 'Structural', threshold_percent: Number(thresholds.Structural ?? 80), minimum_voters: minimumVoters, delay_millis: votingPeriodMs },
          { class: 'Constitutional', threshold_percent: Number(thresholds.Constitutional ?? 90), minimum_voters: minimumVoters, delay_millis: constitutionalDelayMs },
        ],
        process: {
          stages:
            Array.isArray(existingGov.process?.stages) && existingGov.process.stages.length > 0
              ? existingGov.process.stages.map((st: any, idx: number) =>
                  idx === 0 ? { ...st, duration_millis: votingPeriodMs } : st,
                )
              : [
                  {
                    id: 'review',
                    roles: existingRoles,
                    duration_millis: votingPeriodMs,
                    summary: `Step 4 DCF governance profile '${savedEconomics.profileId ?? g.id ?? 'balanced'}'.`,
                  },
                ],
        },
      };
      logs.push(
        `> Applied Step 4 governance profile '${savedEconomics.profileId ?? g.id ?? 'balanced'}' (thresholds 51/67/80/90%, voting ${g.votingPeriodDays ?? 5}d, minVoters ${minimumVoters}, multiOrg ${Boolean(g.multiOrg)}).`
      );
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

    // Determine SRS deployment target mode (API-039 / API-042):
    // - Private blockchain projects launch an isolated local chain on a dedicated port by default.
    // - dApps join the existing network RPC (no validator started).
    const requestedTarget =
      typeof body?.targetMode === 'string'
        ? body.targetMode
        : typeof (blueprint as any)?.chainDetails?.targetMode === 'string'
          ? (blueprint as any).chainDetails.targetMode
          : null;
    const targetMode: 'local_private' | 'existing_network' | 'live_host' =
      requestedTarget === 'existing_network' || requestedTarget === 'local_private' || requestedTarget === 'live_host'
        ? requestedTarget
        : row.projectType === 'blockchain'
          ? 'local_private'
          : 'existing_network';
    const validatorCount =
      typeof body?.validatorCount === 'number' && body.validatorCount > 0
        ? body.validatorCount
        : typeof (blueprint as any)?.chainDetails?.initialValidators === 'number'
          ? (blueprint as any).chainDetails.initialValidators
          : 1;
    const dcfProfile =
      typeof (blueprint as any)?.chainDetails?.consensus === 'string'
        ? (blueprint as any).chainDetails.consensus
        : 'DCF';

    // Run full SRS 7-stage deployment pipeline via Cerulea API (API-037..API-043)
    const pipelineRes = await fetch(`${apiBase}/v1/deployments/execute`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        deploymentId: deployId,
        projectId: params.id,
        projectName: row.name,
        targetMode,
        blueprint: canonicalBlueprint,
        schemaEntities,
        substrate: 'native',
        dcfProfile,
        region: (blueprint as any)?.chainDetails?.region ?? 'local',
        validatorCount,
        existingRpcUrl: rpcUrl || null,
        actor: session.user.email || session.user.id,
      }),
    });
    const pipelineJson = await pipelineRes.json().catch(() => ({}));
    if (Array.isArray(pipelineJson?.logs)) {
      logs.push(...pipelineJson.logs);
    }
    if (!pipelineRes.ok || pipelineJson?.ok !== true) {
      const errMsg = pipelineJson?.error ?? '7-stage deployment pipeline failed and rolled back.';
      return NextResponse.json(
        {
          ok: false,
          code: 'PIPELINE_FAILED',
          error: errMsg,
          deployId,
          targetMode,
          status: pipelineJson?.status ?? 'rolled_back',
          logs,
        },
        { status: 422 }
      );
    }

    const surfaceBasePath = pipelineJson.surfaceBasePath ?? `/v1/surface/${deployId}`;
    onChainInstall = pipelineJson.chainDeploymentId
      ? {
          deploymentId: pipelineJson.chainDeploymentId,
          txHash: '',
          blockHash: '',
          blockNumber: 0,
          submissionStatus: 'finalized',
        }
      : null;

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
      metadata: {
        deployId,
        targetMode,
        installedModules,
        manifestHash,
        surfaceBasePath,
        rpcUrl: pipelineJson.rpcUrl,
        rpcPort: pipelineJson.rpcPort,
        p2pPort: pipelineJson.p2pPort,
        genesisHash: pipelineJson.genesisHash,
        chainDeploymentId: pipelineJson.chainDeploymentId,
      },
    });

    logs.push(`✓ Control-plane deployment ${deployId} complete (status: active, mode: ${targetMode}).`);

    return NextResponse.json({
      ok: true,
      deployId,
      status: 'active',
      targetMode,
      installedModules,
      entityCount,
      manifestHash,
      surfaceBasePath,
      rpcUrl: pipelineJson.rpcUrl,
      rpcPort: pipelineJson.rpcPort,
      p2pPort: pipelineJson.p2pPort,
      genesisHash: pipelineJson.genesisHash,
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
