import fs from 'node:fs';
import path from 'node:path';
import { resolveDependencyClosure } from './moduleCatalogue';
import {
  BLUEPRINT_SCHEMA_VERSION,
  BlueprintDocument,
  hashBlueprint,
  validateBlueprint,
} from './blueprintSchema';

export interface SeedTemplate {
  id: string;
  projectType: 'dapp' | 'blockchain';
  title: string;
  description: string;
  tags?: string[];
  preinstalledModules?: string[];
  modules: string[];
  edges?: Array<{ from: string; to: string; rel: string }>;
  ui?: { pages?: string[] };
}

interface PresetField {
  name: string;
  type: string;
  nullable?: boolean;
  enum?: string[];
  relation?: string;
  format?: string;
}

interface PresetEntity {
  name: string;
  fields: PresetField[];
}

export type TemplateSector = 'dapp' | 'enterprise' | 'govt' | 'shared';

let _templatesCache: SeedTemplate[] | null = null;
let _presetsCache: Record<string, { entities: PresetEntity[] }> | null = null;

function resolveDataFile(fileName: string): string {
  const candidates = [
    path.resolve(process.cwd(), '../frontend/src/data', fileName),
    path.resolve(process.cwd(), 'cerulea-studio/apps/frontend/src/data', fileName),
    path.resolve(__dirname, '../../../frontend/src/data', fileName),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(`Could not locate template data file: ${fileName}`);
}

function loadTemplates(): SeedTemplate[] {
  if (_templatesCache) return _templatesCache;
  const raw = JSON.parse(fs.readFileSync(resolveDataFile('templates.seed.json'), 'utf8'));
  _templatesCache = Array.isArray(raw) ? raw : (raw.templates ?? []);
  return _templatesCache!;
}

function loadPresets(): Record<string, { entities: PresetEntity[] }> {
  if (_presetsCache) return _presetsCache;
  const raw = JSON.parse(fs.readFileSync(resolveDataFile('template-presets.json'), 'utf8'));
  _presetsCache = raw.templates ?? raw;
  return _presetsCache!;
}

export function deriveTemplateSector(t: SeedTemplate): TemplateSector {
  if (t.projectType === 'dapp' || t.id.startsWith('dapp-')) return 'dapp';
  if (t.id.startsWith('ent-')) return 'enterprise';
  if (t.id.startsWith('govt-')) return 'govt';
  return 'shared';
}

export function listTemplates(sector?: TemplateSector): Array<SeedTemplate & { sector: TemplateSector }> {
  const all = loadTemplates().map((t) => ({ ...t, sector: deriveTemplateSector(t) }));
  if (!sector) return all;
  if (sector === 'enterprise') {
    return all.filter((t) => t.sector === 'enterprise' || t.sector === 'shared');
  }
  if (sector === 'govt') {
    return all.filter((t) => t.sector === 'govt' || t.sector === 'shared');
  }
  return all.filter((t) => t.sector === sector);
}

export function getTemplateById(id: string): (SeedTemplate & { sector: TemplateSector }) | undefined {
  const found = loadTemplates().find((t) => t.id === id);
  if (!found) return undefined;
  return { ...found, sector: deriveTemplateSector(found) };
}

function normalizeFieldType(rawType: string): BlueprintDocument['types'][number]['fields'][number]['type'] {
  const t = rawType.toLowerCase().trim();
  if (t === 'number' || t === 'float' || t === 'double' || t === 'decimal') return 'decimal';
  if (t === 'int' || t === 'integer' || t === 'bigint') return 'integer';
  if (t === 'uint256' || t === 'uint') return 'uint256';
  if (t === 'bool' || t === 'boolean') return 'boolean';
  if (t === 'uuid') return 'uuid';
  if (t === 'text') return 'text';
  if (t === 'datetime') return 'datetime';
  if (t === 'date') return 'date';
  if (t === 'timestamp') return 'timestamp';
  if (t === 'address') return 'address';
  if (t === 'bytes32') return 'bytes32';
  if (t === 'hash') return 'hash';
  if (t === 'json' || t === 'object') return 'json';
  if (t === 'enum') return 'enum';
  if (t.startsWith('list')) return 'list';
  if (t.startsWith('map')) return 'map';
  if (t.startsWith('ref')) return 'ref';
  if (t === 'identity') return 'identity';
  return 'string';
}

function isPersonalDataEntity(name: string, fields: PresetField[]): boolean {
  const lower = name.toLowerCase();
  if (/(user|profile|patient|citizen|student|employee|taxpayer|kyc|applicant|holder)/.test(lower)) {
    return true;
  }
  return fields.some((f) => /^(email|phone|mobile|aadhaar|dob|ssn|address)$/i.test(f.name));
}

function buildIdentities(sector: TemplateSector): BlueprintDocument['identities'] {
  if (sector === 'govt') {
    return [
      {
        id: 'unit-dept-admin',
        name: 'Department Administration',
        roles: ['dept_admin', 'approver', 'auditor', 'officer', 'citizen'],
        credentialRequirements: ['verified_identity', 'department_role_attestation'],
        delegationAllowed: true,
        maxDelegationHours: 24,
      },
    ];
  }
  if (sector === 'enterprise' || sector === 'shared') {
    return [
      {
        id: 'unit-org-ops',
        name: 'Organisation Operations',
        roles: ['org_admin', 'approver', 'operator', 'auditor', 'viewer'],
        credentialRequirements: ['sso_identity'],
        delegationAllowed: true,
        maxDelegationHours: 48,
      },
    ];
  }
  return [
    {
      id: 'unit-app-users',
      name: 'Application Users',
      roles: ['owner', 'admin', 'member', 'viewer'],
      credentialRequirements: [],
      delegationAllowed: false,
    },
  ];
}

function inferIntegrationKind(
  moduleId: string,
): BlueprintDocument['integrations'][number]['kind'] | null {
  if (/oracle|chainlink|mock-oracle/.test(moduleId)) return 'oracle';
  if (/bridge|ibc|relayer|da-/.test(moduleId)) return 'bridge';
  if (/webhook/.test(moduleId)) return 'webhook';
  if (/gateway|rpc|graphql|api-gateway|erp/.test(moduleId)) return 'gateway';
  if (/attestation|kyc|kyb|did-vc/.test(moduleId)) return 'attestation';
  if (/sendgrid|ses|twilio|stripe|razorpay|transak|ramp|coinswitch|upi|ipfs|push/.test(moduleId)) {
    return 'provider';
  }
  return null;
}

function inferScreenType(pageTitle: string): BlueprintDocument['views'][number]['screenType'] {
  const lower = pageTitle.toLowerCase();
  if (/explorer|traceability|provenance|audit/.test(lower)) return 'explorer';
  if (/approval|review|queue/.test(lower)) return 'approval';
  if (/create|issue|submit|new/.test(lower)) return 'create';
  if (/dashboard|overview|metric|analytics|home/.test(lower)) return 'dashboard';
  if (/detail|profile/.test(lower)) return 'detail';
  return 'list';
}

export function convertTemplateToBlueprint(
  templateId: string,
  options?: { substrate?: 'blueprint_native' | 'wasm' | 'evm'; sectorOverride?: TemplateSector },
): { blueprint: BlueprintDocument; blueprintHash: string } {
  const tpl = getTemplateById(templateId);
  if (!tpl) {
    throw new Error(`Unknown templateId: ${templateId}`);
  }

  const sector = options?.sectorOverride ?? tpl.sector;
  const substrate = options?.substrate ?? 'blueprint_native';
  const presets = loadPresets();
  const entityDefs = presets[templateId]?.entities ?? [];

  const closure = resolveDependencyClosure(tpl.modules);
  const resolvedModules = closure.ordered.length > 0 ? closure.ordered : tpl.modules;

  // 1. Types
  const types: BlueprintDocument['types'] = entityDefs.map((ent) => ({
    name: ent.name,
    kind: 'record',
    fields: ent.fields.map((f) => {
      const normalized = normalizeFieldType(f.type);
      return {
        name: f.name,
        type: f.relation ? 'ref' : f.enum ? 'enum' : normalized,
        ...(f.nullable ? { nullable: true } : {}),
        ...(normalized === 'decimal' ? { scale: 6 } : {}),
        ...(f.enum ? { enumValues: f.enum } : {}),
        ...(f.relation ? { refTarget: f.relation } : {}),
        ...(f.format ? { format: f.format } : {}),
      };
    }),
  }));

  // 2. Collections
  const collections: BlueprintDocument['collections'] = entityDefs.map((ent) => {
    const pkField =
      ent.fields.find((f) => f.name === 'id')?.name ??
      ent.fields[0]?.name ??
      'id';
    const secondaryIndexes = ent.fields
      .filter((f) => f.name !== pkField && /(id|code|no|number|hash|status|owner|address|sku)$/i.test(f.name))
      .slice(0, 4)
      .map((f) => f.name);
    const personal = isPersonalDataEntity(ent.name, ent.fields);
    return {
      name: ent.name,
      recordType: ent.name,
      primaryKey: pkField,
      secondaryIndexes,
      privacyClass: personal ? 'confidential' : sector === 'dapp' ? 'public' : 'internal',
      retentionDays: sector === 'govt' ? 3650 : 2555,
      purpose: `Primary record store for ${ent.name} in ${tpl.title}.`,
      personalData: personal,
      consentTracking: personal,
      erasureSupported: personal,
    };
  });

  // 3. Identities
  const identities = buildIdentities(sector);
  const roles = identities[0].roles;
  const adminRole = roles[0];
  const memberRole = roles[roles.length - 1];

  // 4. Permissions
  const permissions: BlueprintDocument['permissions'] = [];
  for (const col of collections) {
    permissions.push({
      role: adminRole,
      collection: col.name,
      actions: ['create', 'read', 'update', 'delete', 'approve', 'export'],
      rowScope: 'all',
      deniedFields: [],
    });
    if (memberRole !== adminRole) {
      permissions.push({
        role: memberRole,
        collection: col.name,
        actions: col.privacyClass === 'public' ? ['read'] : ['create', 'read'],
        rowScope: col.privacyClass === 'public' ? 'all' : 'own',
        deniedFields: [],
      });
    }
  }

  // 5. Rules
  const rules: BlueprintDocument['rules'] = collections.map((col) => ({
    id: `rule-${col.name.toLowerCase()}-pk`,
    kind: 'invariant',
    target: col.name,
    statement: `Every ${col.name} record carries a non-empty unique ${col.primaryKey}.`,
    expression: `nonEmpty(record.${col.primaryKey})`,
  }));

  // 6. Actions
  const actions: BlueprintDocument['actions'] = [];
  for (const col of collections) {
    actions.push({
      id: `action-create-${col.name.toLowerCase()}`,
      name: `Create ${col.name}`,
      collection: col.name,
      parameters: entityDefs
        .find((e) => e.name === col.name)
        ?.fields.slice(0, 6)
        .map((f) => ({
          name: f.name,
          type: f.relation ? 'ref' : f.enum ? 'enum' : normalizeFieldType(f.type),
          required: !f.nullable,
        })) ?? [],
      preconditions: [`rule-${col.name.toLowerCase()}-pk`],
      effects: [`insert:${col.name}`, `audit:${col.name}.created`],
      emittedEvents: [`${tpl.id}.${col.name.toLowerCase()}.created`],
      transactionClass: /(payment|transfer|invoice|settlement|bid|award|payout)/i.test(col.name)
        ? 'financial'
        : 'standard',
      permittedRoles: [adminRole, memberRole],
    });
  }

  // 7. Workflows (derive from any entity with a status enum)
  const workflows: BlueprintDocument['workflows'] = [];
  for (const ent of entityDefs) {
    const statusField = ent.fields.find((f) => f.name === 'status' && f.enum && f.enum.length >= 2);
    if (!statusField || !statusField.enum) continue;
    const states = statusField.enum;
    const transitions = [];
    for (let i = 0; i < states.length - 1; i++) {
      transitions.push({
        from: states[i],
        to: states[i + 1],
        guard: `role in [${adminRole}]`,
      });
    }
    workflows.push({
      id: `wf-${ent.name.toLowerCase()}-lifecycle`,
      name: `${ent.name} Lifecycle`,
      initialState: states[0],
      states,
      terminalStates: [states[states.length - 1]],
      transitions,
    });
  }

  // 8. Events
  const events: BlueprintDocument['events'] = collections.map((col) => ({
    name: `${tpl.id}.${col.name.toLowerCase()}.created`,
    sourceModule: resolvedModules[0] ?? tpl.id,
    entity: col.name,
    action: 'created',
    payloadType: col.recordType,
    auditLogged: true,
  }));

  // 9. Views (from ui.pages)
  const pageTitles = tpl.ui?.pages && tpl.ui.pages.length > 0 ? tpl.ui.pages : ['Overview'];
  const views: BlueprintDocument['views'] = pageTitles.map((title, idx) => {
    const col = collections[idx % Math.max(collections.length, 1)];
    const colName = col?.name ?? 'Record';
    const fields =
      entityDefs.find((e) => e.name === colName)?.fields.slice(0, 5).map((f) => f.name) ?? ['id'];
    return {
      id: `view-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
      title,
      collection: colName,
      projection: fields,
      filters: col?.secondaryIndexes ?? [],
      sortBy: col?.primaryKey,
      screenType: inferScreenType(title),
    };
  });

  // 10. Integrations (no credentials stored in Blueprint per BLP-014)
  const integrations: BlueprintDocument['integrations'] = [];
  for (const modId of tpl.modules) {
    const kind = inferIntegrationKind(modId);
    if (!kind) continue;
    integrations.push({
      id: `int-${modId}`,
      moduleId: modId,
      kind,
      driverMode: 'local',
      endpointRef: `env:CERULEA_${modId.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`,
    });
  }

  // 11. Governance
  const governance: BlueprintDocument['governance'] =
    sector === 'govt'
      ? {
          upgradeAuthority: 'department_quorum',
          quorumPercent: 67,
          delayHours: 48,
          changeProcess: 'Structural amendments require multi-department quorum and audit log notice.',
          requiredOrganisations: ['issuing_department', 'oversight_authority'],
        }
      : sector === 'enterprise' || sector === 'shared'
        ? {
            upgradeAuthority: 'consortium_quorum',
            quorumPercent: 67,
            delayHours: 24,
            changeProcess: 'Amendments require consortium quorum approval before execution.',
            requiredOrganisations: ['network_operator', 'member_organisations'],
          }
        : {
            upgradeAuthority: 'workspace_owner',
            quorumPercent: 67,
            delayHours: 0,
            changeProcess: 'Workspace owner approves updates prior to deployment.',
            requiredOrganisations: [],
          };

  // 12. Economics (no token, no gas, no wallet for end users per SRS 2.7 #1 & BLP-016)
  const economics: BlueprintDocument['economics'] = {
    unitOfAccount: 'USD',
    fiatSettlementCurrency: 'USD',
    billingModel: sector === 'dapp' ? 'monthly' : 'one_time',
    endUserGas: 0,
    endUserWalletRequired: false,
  };

  const doc: BlueprintDocument = {
    schemaVersion: BLUEPRINT_SCHEMA_VERSION,
    meta: {
      templateId: tpl.id,
      title: tpl.title,
      description: tpl.description,
      projectType: tpl.projectType,
      sector,
      substrate,
      modules: tpl.modules,
      missingModuleRefs: closure.missingIds,
      links: tpl.edges ?? [],
    },
    types,
    collections,
    identities,
    permissions,
    rules,
    actions,
    workflows,
    events,
    views,
    integrations,
    governance,
    economics,
  };

  const check = validateBlueprint(doc);
  if (!check.valid) {
    const first = check.issues[0];
    throw new Error(`Generated Blueprint failed validation at ${first?.path}: ${first?.message}`);
  }

  return {
    blueprint: doc,
    blueprintHash: hashBlueprint(doc),
  };
}
