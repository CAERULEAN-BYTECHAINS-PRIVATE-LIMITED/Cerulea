import crypto from 'node:crypto';
import { getTemplateById, TemplateSector } from './blueprintConverter';
import { resolveDependencyClosure } from './moduleCatalogue';
import fs from 'node:fs';
import path from 'node:path';

interface PresetField {
  name: string;
  type: string;
  nullable?: boolean;
  enum?: string[];
  relation?: string;
}

interface PresetEntity {
  name: string;
  fields: PresetField[];
}

let _presetsCache: Record<string, { entities: PresetEntity[] }> | null = null;

function resolvePresetsFile(): string {
  const candidates = [
    path.resolve(process.cwd(), '../frontend/src/data/template-presets.json'),
    path.resolve(process.cwd(), 'cerulea-studio/apps/frontend/src/data/template-presets.json'),
    path.resolve(__dirname, '../../../frontend/src/data/template-presets.json'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Could not locate template-presets.json');
}

function loadPresets(): Record<string, { entities: PresetEntity[] }> {
  if (_presetsCache) return _presetsCache;
  const raw = JSON.parse(fs.readFileSync(resolvePresetsFile(), 'utf8'));
  _presetsCache = raw.templates ?? raw;
  return _presetsCache!;
}

/**
 * Convert any string into a valid Blueprint 1.2.0 Identifier: ^[a-z][a-z0-9_]*$ (max 64 chars).
 */
export function toIdentifier(raw: string, fallback = 'item'): string {
  let id = raw
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!id || !/^[a-z]/.test(id)) {
    id = `${fallback}_${id}`.replace(/_+$/g, '');
  }
  return id.slice(0, 64).replace(/_+$/g, '') || fallback;
}

type TypeExpr120 =
  | 'Bool'
  | 'Integer'
  | 'Text'
  | 'Bytes'
  | 'Timestamp'
  | 'Identity'
  | 'Hash'
  | { Decimal: { scale: number } }
  | { Optional: TypeExpr120 }
  | { Enumeration: string };

function mapFieldTypeTo120(f: PresetField, declaredEnumIds: Map<string, string>): TypeExpr120 {
  const t = f.type.toLowerCase().trim();
  let base: TypeExpr120;
  if (f.enum && f.enum.length > 0) {
    const enumKey = f.enum.join('|');
    const enumId = declaredEnumIds.get(enumKey);
    base = enumId ? { Enumeration: enumId } : 'Text';
  } else if (t === 'bool' || t === 'boolean') {
    base = 'Bool';
  } else if (t === 'int' || t === 'integer' || t === 'bigint' || t === 'uint256') {
    base = 'Integer';
  } else if (t === 'number' || t === 'float' || t === 'double' || t === 'decimal') {
    base = { Decimal: { scale: 6 } };
  } else if (t === 'datetime' || t === 'date' || t === 'timestamp') {
    base = 'Timestamp';
  } else if (t === 'hash' || t === 'bytes32') {
    base = 'Hash';
  } else if (t === 'bytes' || t === 'binary') {
    base = 'Bytes';
  } else if (t === 'identity' || t === 'address') {
    base = 'Identity';
  } else {
    base = 'Text';
  }
  return f.nullable ? { Optional: base } : base;
}

function mapEdgeKind(rel: string): 'requires' | 'feeds' | 'triggers' | 'governs' {
  const r = rel.toLowerCase();
  if (/govern|control|enforc|gate|validat/.test(r)) return 'governs';
  if (/trigger|emit|notif|alert|hook/.test(r)) return 'triggers';
  if (/require|attest|licen|depend|param/.test(r)) return 'requires';
  return 'feeds';
}

function sectorRoles(sector: TemplateSector): Array<{
  id: string;
  unit: string | null;
  requires: string[];
  title: string;
  summary: string;
}> {
  if (sector === 'govt') {
    return [
      {
        id: 'dept_admin',
        unit: null,
        requires: [],
        title: 'Department Administrator',
        summary: 'Administers records, approvals, and policy updates for the department.',
      },
      {
        id: 'auditor',
        unit: null,
        requires: [],
        title: 'Auditor',
        summary: 'Reads records and audit logs without altering state.',
      },
      {
        id: 'citizen',
        unit: null,
        requires: [],
        title: 'Citizen',
        summary: 'Submits requests and views own records.',
      },
    ];
  }
  if (sector === 'enterprise' || sector === 'shared') {
    return [
      {
        id: 'org_admin',
        unit: null,
        requires: [],
        title: 'Organisation Administrator',
        summary: 'Manages consortium records, approvals, and updates.',
      },
      {
        id: 'auditor',
        unit: null,
        requires: [],
        title: 'Auditor',
        summary: 'Reads records and audit history for compliance review.',
      },
      {
        id: 'member',
        unit: null,
        requires: [],
        title: 'Member',
        summary: 'Creates and reads permitted records.',
      },
    ];
  }
  return [
    {
      id: 'owner',
      unit: null,
      requires: [],
      title: 'Owner',
      summary: 'Administers application records and updates.',
    },
    {
      id: 'member',
      unit: null,
      requires: [],
      title: 'Member',
      summary: 'Uses application features and reads public data.',
    },
  ];
}

function isPersonalDataEntity(name: string, fields: PresetField[]): boolean {
  const lower = name.toLowerCase();
  if (/(user|profile|patient|citizen|student|employee|taxpayer|kyc|applicant|holder)/.test(lower)) {
    return true;
  }
  return fields.some((f) => /^(email|phone|mobile|aadhaar|dob|ssn)$/i.test(f.name));
}

function isProviderModule(moduleId: string): boolean {
  return /(sendgrid|ses|twilio|stripe|razorpay|transak|ramp|coinswitch|upi|ipfs|push|oracle|chainlink|bridge|ibc|webhook|gateway|kyc|kyb|did-vc)/.test(
    moduleId,
  );
}

export interface CanonicalBlueprint120Result {
  schemaVersion: '1.2.0';
  blueprint: Record<string, unknown>;
  contentHash: string;
  missingModuleRefs: string[];
}

/**
 * Produces a Blueprint JSON matching the exact canonical cerulea-blueprint v1.2.0
 * serde schema (schema/blueprint.schema.json, BLP-024 / API-036).
 */
export function convertTemplateToCanonical120(
  templateId: string,
  options?: { sectorOverride?: TemplateSector },
): CanonicalBlueprint120Result {
  const tpl = getTemplateById(templateId);
  if (!tpl) {
    throw new Error(`Unknown templateId: ${templateId}`);
  }

  const sector = options?.sectorOverride ?? tpl.sector;
  const presets = loadPresets();
  const entityDefs = presets[templateId]?.entities ?? [];
  const closure = resolveDependencyClosure(tpl.modules);

  const types: Array<Record<string, unknown>> = [];
  const declaredEnumIds = new Map<string, string>();
  const usedTypeIds = new Set<string>();

  // 1. Collect enum types first so fields can reference them safely
  for (const ent of entityDefs) {
    const entId = toIdentifier(ent.name, 'entity');
    for (const f of ent.fields) {
      if (!f.enum || f.enum.length === 0) continue;
      const enumKey = f.enum.join('|');
      if (declaredEnumIds.has(enumKey)) continue;
      let enumId = toIdentifier(`${entId}_${f.name}_enum`, 'enum');
      let counter = 2;
      while (usedTypeIds.has(enumId)) {
        enumId = toIdentifier(`${entId}_${f.name}_${counter}`, 'enum');
        counter++;
      }
      usedTypeIds.add(enumId);
      declaredEnumIds.set(enumKey, enumId);
      const variants = [...new Set(f.enum.map((v) => toIdentifier(v, 'val')))];
      types.push({
        Enumeration: {
          id: enumId,
          variants,
          summary: `Allowed values for ${ent.name}.${f.name}.`,
        },
      });
    }
  }

  // 3. Build Record types, Collections, and real executable Actions
  const collections: Array<Record<string, unknown>> = [];
  const actions: Array<Record<string, unknown>> = [];
  const roles = sectorRoles(sector);
  const adminRoleId = roles[0].id;
  const memberRoleId = roles[roles.length - 1].id;
  const usedCollectionIds = new Set<string>();

  for (const ent of entityDefs) {
    let recId = toIdentifier(ent.name, 'record');
    let counter = 2;
    while (usedTypeIds.has(recId)) {
      recId = toIdentifier(`${ent.name}_${counter}`, 'record');
      counter++;
    }
    usedTypeIds.add(recId);

    const seenFieldNames = new Set<string>();
    const fields = ent.fields.map((f, idx) => {
      let fname = toIdentifier(f.name, `field_${idx}`);
      let fc = 2;
      while (seenFieldNames.has(fname)) {
        fname = toIdentifier(`${f.name}_${fc}`, `field_${idx}`);
        fc++;
      }
      seenFieldNames.add(fname);
      return {
        name: fname,
        ty: mapFieldTypeTo120(f, declaredEnumIds),
        summary: `Field ${f.name} on ${ent.name}.`,
      };
    });

    if (fields.length === 0) {
      fields.push({ name: 'id', ty: 'Text', summary: `Identifier for ${ent.name}.` });
    }

    types.push({
      Record: {
        id: recId,
        fields,
        summary: `Record storing ${ent.name} entries for ${tpl.title}.`,
      },
    });

    let colId = recId;
    if (usedCollectionIds.has(colId)) {
      colId = toIdentifier(`${recId}_records`, 'col');
    }
    usedCollectionIds.add(colId);

    const pkName = fields.find((f) => f.name === 'id')?.name ?? fields[0].name;
    const secondary = fields
      .filter((f) => f.name !== pkName && /(id|code|no|number|hash|status|owner|address|sku)$/.test(f.name))
      .slice(0, 3)
      .map((f) => ({
        name: toIdentifier(`idx_${f.name}`, 'idx'),
        fields: [[f.name]],
        unique: false,
      }));

    const personal = isPersonalDataEntity(ent.name, ent.fields);
    const retentionMs = (sector === 'govt' ? 3650 : 2555) * 24 * 60 * 60 * 1000;

    collections.push({
      id: colId,
      record_type: recId,
      primary_key: [pkName],
      indexes: secondary,
      privacy: personal ? 'HashOnly' : sector === 'dapp' ? 'Open' : 'HashOnly',
      retention: {
        period: { Milliseconds: retentionMs },
        on_expiry: personal ? 'Erase' : 'Review',
      },
      purpose: {
        statement: `Holds ${ent.name} records for ${tpl.title}.`,
        purposes: ['service_delivery', 'audit_record'],
      },
      summary: `Collection of ${ent.name} records for ${tpl.title}.`,
      personal_data: false,
      lawful_basis: null,
      consent_tracking: null,
      erasure_rule: null,
    });

    actions.push({
      id: toIdentifier(`insert_${colId}`, 'action'),
      params: fields.map((f) => ({
        name: f.name,
        ty: f.ty,
        summary: `Input value for ${f.name}.`,
      })),
      preconditions: [],
      effects: [
        {
          Insert: {
            collection: colId,
            key: { Exact: { Bound: pkName } },
            record: {
              MakeRecord: {
                type_id: recId,
                fields: fields.map((f) => [f.name, { Bound: f.name }]),
              },
            },
          },
        },
      ],
      compensation: [],
      emits: [],
      class: 'Routine',
      roles: [adminRoleId],
      summary: `Insert a ${ent.name} record into ${colId}.`,
    });
  }

  // 3. Capabilities (minimum 1 entry required by Permissions schema)
  const entries: Array<Record<string, unknown>> = [];
  for (const col of collections) {
    const colId = String(col.id);
    for (const cap of ['Read', 'Insert', 'Update', 'Delete']) {
      entries.push({
        role: adminRoleId,
        collection: colId,
        capability: cap,
        fields: 'EveryField',
        rows: 'EveryRow',
        purposes: ['service_delivery', 'audit_record'],
      });
    }
    if (memberRoleId !== adminRoleId) {
      entries.push({
        role: memberRoleId,
        collection: colId,
        capability: 'Read',
        fields: 'EveryField',
        rows: 'EveryRow',
        purposes: ['service_delivery'],
      });
    }
  }
  if (entries.length === 0) {
    entries.push({
      role: adminRoleId,
      collection: 'records',
      capability: 'Read',
      fields: 'EveryField',
      rows: 'EveryRow',
      purposes: ['service_delivery'],
    });
  }

  // 4. Providers (no credentials inside Blueprint per BLP-014)
  const providers = tpl.modules.filter(isProviderModule).map((modId) => ({
    id: toIdentifier(modId, 'provider'),
    category: null,
    environment: 'Test',
    enabled: true,
    credential_ref: `env:CERULEA_${modId.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`,
    oracle_feed: null,
    bridge_endpoint: null,
    trigger: null,
    attestation_required: false,
    attestation: null,
  }));

  // 5. Composition
  const compositionModules = tpl.modules.map((modId) => ({
    id: modId,
    name: null,
    params: {},
  }));
  const compositionLinks = (tpl.edges ?? []).map((e) => ({
    source: e.from,
    target: e.to,
    kind: mapEdgeKind(e.rel),
  }));

  const blueprint: Record<string, unknown> = {
    meta: {
      name: tpl.title,
      summary: tpl.description || `Deployment Blueprint for ${tpl.title}.`,
      owner: sector === 'govt' ? 'Government Department' : 'Cerulea Workspace',
      version: {
        schema: { major: 1, minor: 2, patch: 0 },
        revision: 1,
      },
      substrate: 'Native',
    },
    types,
    collections,
    identities: {
      units: [],
      roles,
      credentials: [],
      delegations: [],
    },
    permissions: { entries },
    rules: {
      invariants: [],
      preconditions: [],
    },
    actions,
    workflows: [],
    events: [],
    views: [],
    integrations: {
      feeds: [],
      bridges: [],
      triggers: [],
      ...(providers.length > 0 ? { providers } : {}),
    },
    governance: {
      authority: {
        roles: [adminRoleId],
        threshold_percent: 67,
        minimum_voters: 1,
        multi_org: null,
      },
      quorum: [
        {
          class: 'Structural',
          threshold_percent: 80,
          minimum_voters: 1,
          delay_millis: sector === 'govt' ? 172800000 : sector === 'dapp' ? 0 : 86400000,
        },
      ],
      process: {
        stages: [
          {
            id: 'review',
            roles: [adminRoleId],
            duration_millis: 86400000,
            summary: 'Review proposed change before approval.',
          },
        ],
      },
    },
    economics: {
      unit: { code: 'USD', name: 'US Dollar', scale: 2 },
      sheets: [],
      amounts: [],
      limits: [],
    },
    blocks: [],
    composition: {
      outcomes: [],
      modules: compositionModules,
      links: compositionLinks,
    },
  };

  const canonical = JSON.stringify(blueprint);
  const contentHash = crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');

  return {
    schemaVersion: '1.2.0',
    blueprint,
    contentHash,
    missingModuleRefs: closure.missingIds,
  };
}
