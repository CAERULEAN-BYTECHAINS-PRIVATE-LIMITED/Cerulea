import crypto from 'node:crypto';
import { convertTemplateToCanonical120 } from '../blueprint/canonicalBlueprint120';
import { TemplateSector } from '../blueprint/blueprintConverter';

export interface CompilerDiagnostic {
  stage: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  severity: 'error' | 'warning';
  code: string;
  location: string;
  message: string;
  fix: string;
}

export interface AccessManifestEntry {
  actionId: string;
  collection: string;
  reads: Array<{ collection: string; keySpan: 'exact' | 'prefix' | 'full' }>;
  writes: Array<{ collection: string; keySpan: 'exact' | 'prefix' | 'full' }>;
  transactionClass: 'Routine' | 'Financial' | 'Structural' | 'Constitutional';
}

export interface ResolvedClassEntry {
  actionId: string;
  collection: string;
  transactionClass: 'Routine' | 'Financial' | 'Structural' | 'Constitutional';
  thresholdPercent: number;
  delayMillis: number;
}

export interface SurfaceEndpoint {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;
  collection: string;
  filters: string[];
  capability: 'Read' | 'Insert' | 'Update' | 'Delete';
  summary: string;
}

export interface CompilerResult {
  ok: boolean;
  blueprintHash: string;
  manifestHash: string;
  stages: Array<{ stage: number; name: string; status: 'passed' | 'failed'; count: number }>;
  accessManifests: AccessManifestEntry[];
  transactionClasses: ResolvedClassEntry[];
  genesis: {
    blueprintHash: string;
    schemaVersion: string;
    schemaRegistry: Array<{ id: string; kind: string }>;
    identityRoles: string[];
    permissionCount: number;
    providerCount: number;
    minimumValidatorsRequired: number;
    licenceAttestationRequired: boolean;
  };
  surface: {
    basePath: string;
    collectionCount: number;
    endpointCount: number;
    endpoints: SurfaceEndpoint[];
    proofEndpoint: string;
    realtimeChannel: string;
    openApiVersion: string;
  };
  deploymentManifest: {
    blueprintHash: string;
    manifestVersion: string;
    name: string;
    schemaVersion: string;
    substrate: 'native' | 'wasm' | 'evm';
    modules: string[];
    collections: string[];
    roles: string[];
    accessManifestCount: number;
    endpointCount: number;
    governanceAuthorityRoles: string[];
    financialThresholdPercent: number;
    endUserGas: 0;
    endUserWalletRequired: false;
  };
  diagnostics: CompilerDiagnostic[];
}

function sha256(value: unknown): string {
  return crypto.createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex');
}

function detectLinkCycles(links: Array<{ source?: string; target?: string }>): string[][] {
  const adj = new Map<string, string[]>();
  for (const l of links) {
    if (!l.source || !l.target) continue;
    const list = adj.get(l.source) ?? [];
    list.push(l.target);
    adj.set(l.source, list);
  }
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const stack: string[] = [];
  const cycles: string[][] = [];

  function dfs(node: string) {
    if (visited.has(node)) return;
    if (visiting.has(node)) {
      const idx = stack.indexOf(node);
      if (idx >= 0) cycles.push([...stack.slice(idx), node]);
      return;
    }
    visiting.add(node);
    stack.push(node);
    for (const next of adj.get(node) ?? []) {
      dfs(next);
    }
    stack.pop();
    visiting.delete(node);
    visited.add(node);
  }

  for (const key of adj.keys()) {
    dfs(key);
  }
  return cycles;
}

function classifyCollection(name: string): 'Routine' | 'Financial' | 'Structural' | 'Constitutional' {
  if (/(payment|transfer|invoice|settlement|bid|award|payout|ledger|balance|fee|royalty|subsidy)/i.test(name)) {
    return 'Financial';
  }
  if (/(governance|policy|amendment|upgrade|quorum|constitution)/i.test(name)) {
    return 'Constitutional';
  }
  if (/(role|permission|identity|permit|certificate|title|deed|registry|contract)/i.test(name)) {
    return 'Structural';
  }
  return 'Routine';
}

/**
 * SRS v1.0 7-Stage Blueprint Compiler (API-028 through API-035).
 * Pure function taking a canonical v1.2.0 Blueprint and returning all stage
 * artefacts plus structured diagnostics with exact locations and fixes.
 */
export function compileCanonicalBlueprint(
  blueprint: Record<string, any>,
  options?: { substrate?: 'native' | 'wasm' | 'evm' },
): CompilerResult {
  const diagnostics: CompilerDiagnostic[] = [];
  const blueprintHash = sha256(blueprint);
  const substrate = options?.substrate ?? 'native';

  // ── Stage 1: Validate (API-028) ───────────────────────────────────────────
  const types: any[] = Array.isArray(blueprint?.types) ? blueprint.types : [];
  const collections: any[] = Array.isArray(blueprint?.collections) ? blueprint.collections : [];
  const roles: any[] = Array.isArray(blueprint?.identities?.roles) ? blueprint.identities.roles : [];
  const permEntries: any[] = Array.isArray(blueprint?.permissions?.entries) ? blueprint.permissions.entries : [];
  const links: any[] = Array.isArray(blueprint?.composition?.links) ? blueprint.composition.links : [];
  const modules: string[] = Array.isArray(blueprint?.composition?.modules)
    ? blueprint.composition.modules.map((m: any) => String(m?.id ?? '')).filter(Boolean)
    : [];

  const schemaVer = blueprint?.meta?.version?.schema;
  const schemaVerStr = schemaVer ? `${schemaVer.major}.${schemaVer.minor}.${schemaVer.patch}` : 'unknown';
  if (!schemaVer || schemaVer.major !== 1 || schemaVer.minor !== 2) {
    diagnostics.push({
      stage: 1,
      severity: 'error',
      code: 'SCHEMA_VERSION_UNSUPPORTED',
      location: 'meta.version.schema',
      message: `Expected Blueprint schema 1.2.x, got '${schemaVerStr}'.`,
      fix: 'Convert or migrate the Blueprint to schema version 1.2.0 before compiling.',
    });
  }

  const typeIds = new Set<string>();
  const schemaRegistry: Array<{ id: string; kind: string }> = [];
  types.forEach((ty, i) => {
    if (ty?.Record?.id) {
      typeIds.add(ty.Record.id);
      schemaRegistry.push({ id: ty.Record.id, kind: 'Record' });
    } else if (ty?.Enumeration?.id) {
      typeIds.add(ty.Enumeration.id);
      schemaRegistry.push({ id: ty.Enumeration.id, kind: 'Enumeration' });
    } else if (ty?.Sum?.id) {
      typeIds.add(ty.Sum.id);
      schemaRegistry.push({ id: ty.Sum.id, kind: 'Sum' });
    } else {
      diagnostics.push({
        stage: 1,
        severity: 'error',
        code: 'INVALID_TYPE_DEF',
        location: `types[${i}]`,
        message: 'Type entry must be a Record, Enumeration, or Sum with an id.',
        fix: 'Wrap the type definition in Record, Enumeration, or Sum with a valid identifier.',
      });
    }
  });

  // Resolve Enumeration / Record / Sum field references
  types.forEach((ty, ti) => {
    const fields: any[] = ty?.Record?.fields ?? [];
    fields.forEach((f, fi) => {
      const refId =
        f?.ty?.Enumeration ??
        f?.ty?.Record ??
        f?.ty?.Sum ??
        f?.ty?.Optional?.Enumeration ??
        f?.ty?.Optional?.Record ??
        f?.ty?.Optional?.Sum;
      if (typeof refId === 'string' && !typeIds.has(refId)) {
        diagnostics.push({
          stage: 1,
          severity: 'error',
          code: 'UNRESOLVED_TYPE_REF',
          location: `types[${ti}].Record.fields[${fi}].ty`,
          message: `Field '${f.name}' references undeclared type '${refId}'.`,
          fix: `Declare type '${refId}' in the types section or change the field type.`,
        });
      }
    });
  });

  const collectionIds = new Set<string>();
  collections.forEach((c, i) => {
    if (!c?.id) {
      diagnostics.push({
        stage: 1,
        severity: 'error',
        code: 'COLLECTION_MISSING_ID',
        location: `collections[${i}]`,
        message: 'Collection is missing an id.',
        fix: 'Provide a lowercase snake_case identifier for the collection.',
      });
      return;
    }
    collectionIds.add(c.id);
    if (!typeIds.has(c.record_type)) {
      diagnostics.push({
        stage: 1,
        severity: 'error',
        code: 'UNRESOLVED_RECORD_TYPE',
        location: `collections[${i}].record_type`,
        message: `Collection '${c.id}' references missing record type '${c.record_type}'.`,
        fix: `Declare Record type '${c.record_type}' in the types section.`,
      });
    }
  });

  const roleIds = new Set<string>();
  if (roles.length === 0) {
    diagnostics.push({
      stage: 1,
      severity: 'error',
      code: 'IDENTITIES_EMPTY_ROLES',
      location: 'identities.roles',
      message: 'At least one role must be declared in identities.roles.',
      fix: 'Add at least one role (for example owner or org_admin) to identities.roles.',
    });
  } else {
    for (const r of roles) {
      if (r?.id) roleIds.add(r.id);
    }
  }

  permEntries.forEach((p, i) => {
    if (!roleIds.has(p?.role)) {
      diagnostics.push({
        stage: 1,
        severity: 'error',
        code: 'PERMISSION_UNKNOWN_ROLE',
        location: `permissions.entries[${i}].role`,
        message: `Permission entry references unknown role '${p?.role}'.`,
        fix: `Declare role '${p?.role}' in identities.roles or update the permission entry.`,
      });
    }
    if (collectionIds.size > 0 && !collectionIds.has(p?.collection)) {
      diagnostics.push({
        stage: 1,
        severity: 'error',
        code: 'PERMISSION_UNKNOWN_COLLECTION',
        location: `permissions.entries[${i}].collection`,
        message: `Permission entry references unknown collection '${p?.collection}'.`,
        fix: `Declare collection '${p?.collection}' or remove the stale permission entry.`,
      });
    }
  });

  const linkCycles = detectLinkCycles(links);
  for (const cycle of linkCycles) {
    diagnostics.push({
      stage: 1,
      severity: 'error',
      code: 'COMPOSITION_CYCLE',
      location: 'composition.links',
      message: `Composition link cycle detected: ${cycle.join(' -> ')}.`,
      fix: 'Remove or invert one link in the cycle so the dependency graph is acyclic.',
    });
  }

  const stage1Errors = diagnostics.filter((d) => d.stage === 1 && d.severity === 'error').length;

  // ── Stage 2: Derive Access Manifests (API-029 / AMF-001–AMF-003) ──────────
  const accessManifests: AccessManifestEntry[] = [];
  for (const c of collections) {
    const colId = String(c.id);
    const txClass = classifyCollection(colId);
    accessManifests.push(
      {
        actionId: `read_${colId}`,
        collection: colId,
        reads: [{ collection: colId, keySpan: 'exact' }],
        writes: [],
        transactionClass: 'Routine',
      },
      {
        actionId: `insert_${colId}`,
        collection: colId,
        reads: [{ collection: colId, keySpan: 'exact' }],
        writes: [{ collection: colId, keySpan: 'exact' }],
        transactionClass: txClass,
      },
      {
        actionId: `update_${colId}`,
        collection: colId,
        reads: [{ collection: colId, keySpan: 'exact' }],
        writes: [{ collection: colId, keySpan: 'exact' }],
        transactionClass: txClass,
      },
      {
        actionId: `delete_${colId}`,
        collection: colId,
        reads: [{ collection: colId, keySpan: 'exact' }],
        writes: [{ collection: colId, keySpan: 'exact' }],
        transactionClass: txClass === 'Routine' ? 'Structural' : txClass,
      },
    );
  }

  // ── Stage 3: Resolve Transaction Classes (API-030) ────────────────────────
  const quorumRules: any[] = Array.isArray(blueprint?.governance?.quorum) ? blueprint.governance.quorum : [];
  const quorumByClass = new Map<string, { threshold: number; delay: number }>();
  for (const q of quorumRules) {
    if (q?.class) {
      quorumByClass.set(q.class, {
        threshold: Number(q.threshold_percent ?? 67),
        delay: Number(q.delay_millis ?? 0),
      });
    }
  }
  const transactionClasses: ResolvedClassEntry[] = accessManifests.map((m) => {
    const matched = quorumByClass.get(m.transactionClass);
    const floor =
      m.transactionClass === 'Constitutional'
        ? 90
        : m.transactionClass === 'Structural'
          ? 80
          : m.transactionClass === 'Financial'
            ? 67
            : 51;
    return {
      actionId: m.actionId,
      collection: m.collection,
      transactionClass: m.transactionClass,
      thresholdPercent: Math.max(floor, matched?.threshold ?? floor),
      delayMillis: matched?.delay ?? (m.transactionClass === 'Constitutional' ? 172800000 : 0),
    };
  });

  // ── Stage 4: Produce Genesis State (API-031) ──────────────────────────────
  const providers: any[] = Array.isArray(blueprint?.integrations?.providers) ? blueprint.integrations.providers : [];
  const genesis = {
    blueprintHash,
    schemaVersion: schemaVerStr,
    schemaRegistry,
    identityRoles: [...roleIds],
    permissionCount: permEntries.length,
    providerCount: providers.length,
    minimumValidatorsRequired: 4, // BFT safety bound: n > 3f (f >= 1 => n >= 4)
    licenceAttestationRequired: true,
  };

  // ── Stage 5: Generate Surface Description (API-032 / API-075–API-081) ─────
  const endpoints: SurfaceEndpoint[] = [];
  for (const c of collections) {
    const colId = String(c.id);
    const filters = Array.isArray(c.indexes)
      ? c.indexes.flatMap((idx: any) => (Array.isArray(idx.fields) ? idx.fields.map((fp: string[]) => fp.join('.')) : []))
      : [];
    endpoints.push(
      { method: 'GET', path: `/api/surface/collections/${colId}`, collection: colId, filters, capability: 'Read', summary: `List ${colId} records with filter, sort, and pagination.` },
      { method: 'GET', path: `/api/surface/collections/${colId}/:key`, collection: colId, filters: [], capability: 'Read', summary: `Fetch a single ${colId} record by primary key.` },
      { method: 'POST', path: `/api/surface/collections/${colId}`, collection: colId, filters: [], capability: 'Insert', summary: `Create a new ${colId} record.` },
      { method: 'PUT', path: `/api/surface/collections/${colId}/:key`, collection: colId, filters: [], capability: 'Update', summary: `Update an existing ${colId} record.` },
      { method: 'DELETE', path: `/api/surface/collections/${colId}/:key`, collection: colId, filters: [], capability: 'Delete', summary: `Delete a ${colId} record.` },
    );
  }
  const surface = {
    basePath: '/api/surface',
    collectionCount: collections.length,
    endpointCount: endpoints.length,
    endpoints,
    proofEndpoint: '/api/surface/proofs/verify',
    realtimeChannel: '/api/surface/stream',
    openApiVersion: '3.1.0',
  };

  // ── Stage 6: Produce Deployment Manifest (API-033) ────────────────────────
  const authorityRoles: string[] = Array.isArray(blueprint?.governance?.authority?.roles)
    ? blueprint.governance.authority.roles.map(String)
    : [];
  const deploymentManifest = {
    blueprintHash,
    manifestVersion: '1.0.0',
    name: String(blueprint?.meta?.name ?? 'Untitled'),
    schemaVersion: schemaVerStr,
    substrate,
    modules,
    collections: [...collectionIds],
    roles: [...roleIds],
    accessManifestCount: accessManifests.length,
    endpointCount: endpoints.length,
    governanceAuthorityRoles: authorityRoles,
    financialThresholdPercent: Math.max(67, quorumByClass.get('Financial')?.threshold ?? 67),
    endUserGas: 0 as const,
    endUserWalletRequired: false as const,
  };
  const manifestHash = sha256(deploymentManifest);

  // ── Stage 7: Static Analysis & Diagnostics (API-034, API-035) ─────────────
  for (const c of collections) {
    const colId = String(c.id);
    const hasWriteGrant = permEntries.some(
      (p) => p?.collection === colId && (p?.capability === 'Insert' || p?.capability === 'Update' || p?.capability === 'Delete'),
    );
    if (!hasWriteGrant) {
      diagnostics.push({
        stage: 7,
        severity: 'warning',
        code: 'COLLECTION_READ_ONLY',
        location: `permissions.entries[collection=${colId}]`,
        message: `Collection '${colId}' has no Insert, Update, or Delete capability grant.`,
        fix: `Add a write capability entry for an authorised role if '${colId}' should accept mutations.`,
      });
    }
  }
  if (authorityRoles.length === 0) {
    diagnostics.push({
      stage: 7,
      severity: 'error',
      code: 'UNGUARDED_GOVERNANCE',
      location: 'governance.authority.roles',
      message: 'No upgrade authority role is declared.',
      fix: 'Assign at least one administrative role to governance.authority.roles.',
    });
  }

  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const stage7Errors = diagnostics.filter((d) => d.stage === 7 && d.severity === 'error').length;

  return {
    ok: errorCount === 0,
    blueprintHash,
    manifestHash,
    stages: [
      { stage: 1, name: 'Validate', status: stage1Errors === 0 ? 'passed' : 'failed', count: types.length + collections.length },
      { stage: 2, name: 'Access Manifests', status: 'passed', count: accessManifests.length },
      { stage: 3, name: 'Transaction Classes', status: 'passed', count: transactionClasses.length },
      { stage: 4, name: 'Genesis State', status: 'passed', count: genesis.schemaRegistry.length },
      { stage: 5, name: 'Generated Surface', status: 'passed', count: surface.endpointCount },
      { stage: 6, name: 'Deployment Manifest', status: 'passed', count: deploymentManifest.collections.length },
      { stage: 7, name: 'Static Analysis & Diagnostics', status: stage7Errors === 0 ? 'passed' : 'failed', count: diagnostics.length },
    ],
    accessManifests,
    transactionClasses,
    genesis,
    surface,
    deploymentManifest,
    diagnostics,
  };
}

export function compileTemplateById(
  templateId: string,
  options?: { substrate?: 'native' | 'wasm' | 'evm'; sectorOverride?: TemplateSector },
): CompilerResult {
  const { blueprint } = convertTemplateToCanonical120(templateId, {
    sectorOverride: options?.sectorOverride,
  });
  return compileCanonicalBlueprint(blueprint, { substrate: options?.substrate });
}
