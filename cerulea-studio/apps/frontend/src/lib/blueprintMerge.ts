/**
 * Merges Step 3 Data Schema entities that have at least one `on-chain` field
 * into a canonical v1.2.0 Blueprint before compilation and on-chain install
 * (`STU-060`, `STU-061`, `BLP-002`, `API-028`).
 *
 * Only entities with at least one `on-chain` field are added so the compiled
 * Blueprint stays compact under `MaxBlueprintBytes` while guaranteeing every
 * field toggled to `On-Chain` in Studio has a real collection, `insert_*`
 * action, and role permissions on the target chain.
 */

export interface Step3FieldInput {
  name?: string;
  type?: string;
  kind?: string;
  storage?: string;
  onChain?: boolean;
  required?: boolean;
  unique?: boolean;
  private?: boolean;
}

export interface Step3EntityInput {
  id?: string;
  name?: string;
  fields?: Step3FieldInput[];
}

function isOnChainField(field: Step3FieldInput): boolean {
  if (field.onChain === true) return true;
  const raw = String(field.storage ?? '').trim().toLowerCase();
  return raw === 'onchain' || raw === 'on-chain' || raw === 'on_chain' || raw === 'chain';
}

function normalizeCollectionId(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '');
}

function normalizeFieldId(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '');
}

function mapFieldType(rawType: string): string | Record<string, unknown> {
  const t = rawType.trim().toLowerCase();
  if (t === 'bool' || t === 'boolean') return 'Bool';
  if (t === 'int' || t === 'integer' || t === 'number' || t === 'bigint' || t === 'u64' || t === 'i64') {
    return 'Integer';
  }
  if (t === 'decimal' || t === 'float' || t === 'double' || t === 'amount') {
    return { Decimal: { scale: 6 } };
  }
  if (t === 'bytes' || t === 'bytea' || t === 'blob') return 'Bytes';
  if (t === 'datetime' || t === 'date' || t === 'timestamp' || t === 'time') return 'Timestamp';
  if (t === 'address' || t === 'identity' || t === 'account' || t === 'wallet') return 'Identity';
  if (t === 'hash' || t === 'digest' || t === 'sha256') return 'Hash';
  return 'Text';
}

export function mergeOnChainSchemaEntitiesIntoBlueprint(
  blueprint: Record<string, unknown>,
  schemaEntities: Step3EntityInput[] | null | undefined,
): { blueprint: Record<string, unknown>; mergedCollections: string[] } {
  if (!Array.isArray(schemaEntities) || schemaEntities.length === 0) {
    return { blueprint, mergedCollections: [] };
  }

  const types = Array.isArray(blueprint.types) ? [...(blueprint.types as any[])] : [];
  const collections = Array.isArray(blueprint.collections) ? [...(blueprint.collections as any[])] : [];
  const actions = Array.isArray(blueprint.actions) ? [...(blueprint.actions as any[])] : [];
  const permissionsObj =
    blueprint.permissions && typeof blueprint.permissions === 'object'
      ? { ...(blueprint.permissions as Record<string, any>) }
      : ({ entries: [] } as Record<string, any>);
  const permEntries: any[] = Array.isArray(permissionsObj.entries) ? [...permissionsObj.entries] : [];

  const existingCollectionIds = new Set(
    collections.map((c) => normalizeCollectionId(String(c?.id ?? ''))).filter(Boolean),
  );
  const existingTypeIds = new Set(
    types
      .map((t) => {
        if (t?.Record?.id) return normalizeCollectionId(String(t.Record.id));
        if (t?.Enumeration?.id) return normalizeCollectionId(String(t.Enumeration.id));
        return '';
      })
      .filter(Boolean),
  );
  const existingActionIds = new Set(
    actions.map((a) => String(a?.id ?? '').trim().toLowerCase()).filter(Boolean),
  );

  const roles = Array.isArray((blueprint.identities as any)?.roles)
    ? ((blueprint.identities as any).roles as Array<{ id?: string }>)
    : [];
  const primaryRole = typeof roles[0]?.id === 'string' && roles[0].id.trim() ? roles[0].id.trim() : 'owner';

  const mergedCollections: string[] = [];

  for (const ent of schemaEntities) {
    const rawName = String(ent?.name ?? ent?.id ?? '').trim();
    if (!rawName) continue;
    const fields = Array.isArray(ent?.fields) ? ent.fields : [];
    const hasOnChain = fields.some(isOnChainField);
    if (!hasOnChain) continue;

    const colId = normalizeCollectionId(rawName);
    if (!colId || existingCollectionIds.has(colId)) continue;

    const seenFields = new Set<string>();
    const bpFields: Array<{ name: string; ty: string | Record<string, unknown>; summary: string }> = [];
    for (const f of fields) {
      const fname = normalizeFieldId(String(f?.name ?? ''));
      if (!fname || seenFields.has(fname)) continue;
      seenFields.add(fname);
      bpFields.push({
        name: fname,
        ty: mapFieldType(String(f?.type ?? f?.kind ?? 'Text')),
        summary: `Field ${fname} on ${rawName}.`,
      });
    }
    if (bpFields.length === 0) continue;

    const pkField = seenFields.has('id') ? 'id' : bpFields[0].name;

    if (!existingTypeIds.has(colId)) {
      types.push({
        Record: {
          id: colId,
          fields: bpFields,
          summary: `Record storing ${rawName} entries from Step 3 Data Schema.`,
        },
      });
      existingTypeIds.add(colId);
    }

    collections.push({
      id: colId,
      record_type: colId,
      primary_key: [pkField],
      indexes: [],
      privacy: 'HashOnly',
      retention: {
        period: { Milliseconds: 220752000000 },
        on_expiry: 'Review',
      },
      purpose: {
        statement: `Holds ${rawName} records configured in Studio Step 3 Data Schema.`,
        purposes: ['service_delivery', 'audit_record'],
      },
      summary: `Collection of ${rawName} records with On-Chain fields.`,
      personal_data: false,
      lawful_basis: null,
      consent_tracking: null,
      erasure_rule: null,
    });
    existingCollectionIds.add(colId);

    const actionId = `insert_${colId}`;
    if (!existingActionIds.has(actionId)) {
      actions.push({
        id: actionId,
        params: bpFields.map((f) => ({
          name: f.name,
          ty: f.ty,
          summary: `Input value for ${f.name}.`,
        })),
        preconditions: [],
        effects: [
          {
            Insert: {
              collection: colId,
              key: { Exact: { Bound: pkField } },
              record: {
                MakeRecord: {
                  type_id: colId,
                  fields: bpFields.map((f) => [f.name, { Bound: f.name }]),
                },
              },
            },
          },
        ],
        compensation: [],
        emits: [],
        class: 'Routine',
        roles: [primaryRole],
        summary: `Insert a ${rawName} record into ${colId}.`,
      });
      existingActionIds.add(actionId);
    }

    for (const capability of ['Read', 'Insert', 'Update', 'Delete']) {
      permEntries.push({
        role: primaryRole,
        collection: colId,
        capability,
        fields: 'EveryField',
        rows: 'EveryRow',
        purposes: ['service_delivery', 'audit_record'],
      });
    }

    mergedCollections.push(colId);
  }

  if (mergedCollections.length === 0) {
    return { blueprint, mergedCollections: [] };
  }

  permissionsObj.entries = permEntries;
  return {
    blueprint: {
      ...blueprint,
      types,
      collections,
      actions,
      permissions: permissionsObj,
    },
    mergedCollections,
  };
}
