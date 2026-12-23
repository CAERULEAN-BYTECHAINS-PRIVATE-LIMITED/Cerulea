// project-state.ts
// Single project state module for reading and saving Project, Blueprint (with expectedVersion),
// and Build State (foundation, compose, policies, substrate, stepFlags, disclosureLevel, wizardFlag, drafts) (STU-163).

export type DisclosureLevel = 'template' | 'outcomes' | 'designer' | 'blueprint';

export interface BuildStateDocument {
  foundation: Record<string, unknown>;
  compose: Record<string, unknown>;
  policies: Record<string, unknown>;
  substrate: Record<string, unknown>;
  stepFlags: Record<string, boolean>;
  disclosureLevel: DisclosureLevel;
  wizardFlag: boolean;
  drafts: {
    moduleGraph?: { nodes: unknown[]; edges: unknown[] } | null;
    logicGraphs?: Record<string, unknown>;
    stepDrafts?: Record<string, unknown>;
  };
}

export interface LoadedProjectState {
  project: Record<string, any> | null;
  blueprint: Record<string, any> | null;
  blueprintVersion: number;
  buildState: BuildStateDocument;
}

export const DEFAULT_BUILD_STATE: BuildStateDocument = {
  foundation: {},
  compose: {},
  policies: {},
  substrate: {},
  stepFlags: {
    intent: false,
    modules: false,
    schema: false,
    economics: false,
    integrations: false,
    interface: false,
  },
  disclosureLevel: 'designer',
  wizardFlag: false,
  drafts: {},
};

export async function loadUnifiedProjectState(projectId: string): Promise<LoadedProjectState> {
  const [projRes, bsRes] = await Promise.all([
    fetch(`/api/projects/${encodeURIComponent(projectId)}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch(`/api/projects/${encodeURIComponent(projectId)}/build-state`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);

  const project = projRes?.project ?? projRes ?? null;
  const rawBp = project?.blueprintJson ?? project?.blueprint ?? null;
  let blueprint: Record<string, any> | null = null;
  try {
    blueprint = typeof rawBp === 'string' ? JSON.parse(rawBp) : rawBp;
  } catch {
    blueprint = null;
  }
  const blueprintVersion = Number(project?.blueprintVersion ?? blueprint?.meta?.version ?? 1);

  const rawBs = bsRes?.buildState ?? project?.buildState ?? {};
  const buildState: BuildStateDocument = {
    ...DEFAULT_BUILD_STATE,
    ...rawBs,
    stepFlags: {
      ...DEFAULT_BUILD_STATE.stepFlags,
      ...(rawBs?.stepFlags || {}),
    },
    drafts: {
      ...DEFAULT_BUILD_STATE.drafts,
      ...(rawBs?.drafts || {}),
    },
  };

  return { project, blueprint, blueprintVersion, buildState };
}

export async function saveBlueprintWithVersion(params: {
  projectId: string;
  blueprint: Record<string, unknown>;
  expectedVersion: number;
}): Promise<{ ok: boolean; version?: number; contentAddress?: string; unchanged?: boolean; conflict?: boolean; error?: string }> {
  const res = await fetch(`/api/projects/${encodeURIComponent(params.projectId)}/blueprint`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      expectedVersion: params.expectedVersion,
      blueprint: params.blueprint,
    }),
  });

  if (res.status === 409) {
    const data = await res.json().catch(() => null);
    return { ok: false, conflict: true, error: data?.error?.fix ?? `Blueprint version conflict (HTTP 409).` };
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    const error = data?.error;
    return { ok: false, error: error?.message ? `${error.message} ${error.fix ?? ''}`.trim() : `Blueprint save failed (HTTP ${res.status})` };
  }
  const data = await res.json().catch(() => null);
  if (typeof data?.version !== 'number' || typeof data?.contentAddress !== 'string') {
    return { ok: false, error: 'Blueprint save response missing version or contentAddress.' };
  }
  return {
    ok: true,
    version: data.version,
    contentAddress: data.contentAddress,
    ...(data.unchanged === true ? { unchanged: true } : {}),
  };
}

export async function saveBuildStatePatch(
  projectId: string,
  patch: Partial<BuildStateDocument>,
): Promise<boolean> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/build-state`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  }).catch(() => null);
  return Boolean(res?.ok);
}
