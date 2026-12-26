import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

export const BLUEPRINT_SCHEMA_VERSION = '1.0.0' as const;

export const BlueprintPrimitiveTypeSchema = z.enum([
  'uuid',
  'string',
  'text',
  'integer',
  'uint256',
  'decimal',
  'boolean',
  'datetime',
  'date',
  'timestamp',
  'identity',
  'address',
  'bytes32',
  'hash',
  'json',
  'enum',
  'list',
  'map',
  'optional',
  'ref',
]);

export const BlueprintFieldSchema = z.object({
  name: z.string().min(1),
  type: BlueprintPrimitiveTypeSchema,
  nullable: z.boolean().optional(),
  scale: z.number().int().min(0).max(36).optional(),
  enumValues: z.array(z.string().min(1)).optional(),
  refTarget: z.string().min(1).optional(),
  format: z.string().min(1).optional(),
});

export const BlueprintTypeDefSchema = z.object({
  name: z.string().min(1),
  kind: z.enum(['record', 'enum', 'sum']),
  fields: z.array(BlueprintFieldSchema).min(1),
  sourceModule: z.string().optional(),
});

export const BlueprintCollectionSchema = z.object({
  name: z.string().min(1),
  recordType: z.string().min(1),
  primaryKey: z.string().min(1),
  secondaryIndexes: z.array(z.string().min(1)),
  privacyClass: z.enum(['public', 'internal', 'confidential', 'encrypted']),
  retentionDays: z.number().int().positive(),
  purpose: z.string().min(1),
  personalData: z.boolean(),
  consentTracking: z.boolean(),
  erasureSupported: z.boolean(),
});

export const BlueprintIdentityUnitSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  roles: z.array(z.string().min(1)).min(1),
  credentialRequirements: z.array(z.string()),
  delegationAllowed: z.boolean(),
  maxDelegationHours: z.number().int().positive().optional(),
});

export const BlueprintPermissionSchema = z.object({
  role: z.string().min(1),
  collection: z.string().min(1),
  actions: z.array(z.enum(['create', 'read', 'update', 'delete', 'approve', 'export'])).min(1),
  rowScope: z.enum(['all', 'own', 'unit', 'assigned']),
  deniedFields: z.array(z.string()),
});

export const BlueprintRuleSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['invariant', 'precondition']),
  target: z.string().min(1),
  statement: z.string().min(1),
  expression: z.string().min(1),
});

export const BlueprintActionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  collection: z.string().min(1),
  parameters: z.array(
    z.object({
      name: z.string().min(1),
      type: BlueprintPrimitiveTypeSchema,
      required: z.boolean(),
    }),
  ),
  preconditions: z.array(z.string()),
  effects: z.array(z.string()).min(1),
  emittedEvents: z.array(z.string()),
  transactionClass: z.enum(['standard', 'financial', 'structural', 'read']),
  permittedRoles: z.array(z.string().min(1)).min(1),
});

export const BlueprintWorkflowSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  initialState: z.string().min(1),
  states: z.array(z.string().min(1)).min(1),
  terminalStates: z.array(z.string().min(1)).min(1),
  transitions: z.array(
    z.object({
      from: z.string().min(1),
      to: z.string().min(1),
      guard: z.string().min(1),
      timeoutHours: z.number().int().positive().optional(),
    }),
  ),
});

export const BlueprintEventSchema = z.object({
  name: z.string().min(1),
  sourceModule: z.string().min(1),
  entity: z.string().min(1),
  action: z.string().min(1),
  payloadType: z.string().min(1),
  auditLogged: z.boolean(),
});

export const BlueprintViewSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  collection: z.string().min(1),
  projection: z.array(z.string().min(1)),
  filters: z.array(z.string()),
  sortBy: z.string().optional(),
  screenType: z.enum(['list', 'detail', 'create', 'edit', 'approval', 'explorer', 'dashboard']),
});

export const BlueprintIntegrationSchema = z.object({
  id: z.string().min(1),
  moduleId: z.string().min(1),
  kind: z.enum(['oracle', 'bridge', 'provider', 'webhook', 'attestation', 'gateway']),
  driverMode: z.enum(['local', 'live']),
  endpointRef: z.string().min(1),
});

export const BlueprintGovernanceSchema = z.object({
  upgradeAuthority: z.string().min(1),
  quorumPercent: z.number().int().min(51).max(100),
  delayHours: z.number().int().min(0),
  changeProcess: z.string().min(1),
  requiredOrganisations: z.array(z.string()),
});

export const BlueprintEconomicsSchema = z
  .object({
    unitOfAccount: z.string().min(1),
    fiatSettlementCurrency: z.string().min(3).max(3),
    billingModel: z.enum(['monthly', 'one_time', 'none']),
    endUserGas: z.literal(0),
    endUserWalletRequired: z.literal(false),
  })
  .optional();

export const BlueprintMetaSchema = z.object({
  templateId: z.string().min(1),
  title: z.string().min(1),
  description: z.string(),
  projectType: z.enum(['dapp', 'blockchain']),
  sector: z.enum(['dapp', 'enterprise', 'govt', 'shared']),
  substrate: z.enum(['blueprint_native', 'wasm', 'evm']),
  modules: z.array(z.string().min(1)),
  missingModuleRefs: z.array(z.string()),
  links: z.array(
    z.object({
      from: z.string().min(1),
      to: z.string().min(1),
      rel: z.string().min(1),
    }),
  ),
});

/**
 * Canonical SRS v1.0 12-Section Blueprint Schema (BLP-001 through BLP-024).
 */
export const BlueprintDocumentSchema = z
  .object({
    schemaVersion: z.literal(BLUEPRINT_SCHEMA_VERSION),
    meta: BlueprintMetaSchema,
    types: z.array(BlueprintTypeDefSchema),
    collections: z.array(BlueprintCollectionSchema),
    identities: z.array(BlueprintIdentityUnitSchema).min(1),
    permissions: z.array(BlueprintPermissionSchema),
    rules: z.array(BlueprintRuleSchema),
    actions: z.array(BlueprintActionSchema),
    workflows: z.array(BlueprintWorkflowSchema),
    events: z.array(BlueprintEventSchema),
    views: z.array(BlueprintViewSchema),
    integrations: z.array(BlueprintIntegrationSchema),
    governance: BlueprintGovernanceSchema,
    economics: BlueprintEconomicsSchema,
  })
  .superRefine((doc, ctx) => {
    const typeNames = new Set(doc.types.map((t) => t.name));
    const collectionNames = new Set(doc.collections.map((c) => c.name));
    const roleNames = new Set(doc.identities.flatMap((u) => u.roles));

    for (let i = 0; i < doc.collections.length; i++) {
      const col = doc.collections[i];
      if (!typeNames.has(col.recordType)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['collections', i, 'recordType'],
          message: `Collection '${col.name}' references missing record type '${col.recordType}'.`,
        });
      }
      if (col.personalData && (!col.consentTracking || !col.erasureSupported)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['collections', i],
          message: `Collection '${col.name}' holds personal data and must enable consentTracking and erasureSupported (BLP-006).`,
        });
      }
    }

    for (let i = 0; i < doc.permissions.length; i++) {
      const perm = doc.permissions[i];
      if (!roleNames.has(perm.role)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['permissions', i, 'role'],
          message: `Permission references unknown role '${perm.role}'.`,
        });
      }
      if (!collectionNames.has(perm.collection)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['permissions', i, 'collection'],
          message: `Permission references unknown collection '${perm.collection}'.`,
        });
      }
    }

    for (let i = 0; i < doc.workflows.length; i++) {
      const wf = doc.workflows[i];
      const stateSet = new Set(wf.states);
      if (!stateSet.has(wf.initialState)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['workflows', i, 'initialState'],
          message: `Workflow '${wf.name}' initialState '${wf.initialState}' is not in states list.`,
        });
      }
      const reachable = new Set<string>([wf.initialState]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const tr of wf.transitions) {
          if (reachable.has(tr.from) && !reachable.has(tr.to)) {
            reachable.add(tr.to);
            changed = true;
          }
        }
      }
      for (const s of wf.states) {
        if (!reachable.has(s)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['workflows', i, 'states'],
            message: `Workflow '${wf.name}' has unreachable state '${s}' (BLP-011).`,
          });
        }
      }
    }
  });

export type BlueprintDocument = z.infer<typeof BlueprintDocumentSchema>;

export interface BlueprintValidationIssue {
  path: string;
  message: string;
}

export function validateBlueprint(input: unknown): {
  valid: boolean;
  blueprint?: BlueprintDocument;
  issues: BlueprintValidationIssue[];
} {
  const result = BlueprintDocumentSchema.safeParse(input);
  if (result.success) {
    return { valid: true, blueprint: result.data, issues: [] };
  }
  return {
    valid: false,
    issues: result.error.issues.map((issue) => ({
      path: issue.path.join('.') || 'root',
      message: issue.message,
    })),
  };
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (value !== null && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) {
        sorted[key] = sortKeysDeep(v);
      }
    }
    return sorted;
  }
  return value;
}

/**
 * Canonical encoding (BLP-004): fixed sorted key order, no optional whitespace.
 */
export function canonicalEncodeBlueprint(doc: BlueprintDocument): string {
  return JSON.stringify(sortKeysDeep(doc));
}

/**
 * Content-addressed Blueprint identifier: SHA-256 of canonical encoding (BLP-004).
 */
export function hashBlueprint(doc: BlueprintDocument): string {
  return crypto.createHash('sha256').update(canonicalEncodeBlueprint(doc), 'utf8').digest('hex');
}

export function getBlueprintSchemaMetadata() {
  const candidates = [
    path.resolve(process.cwd(), 'schema/blueprint.schema.json'),
    path.resolve(process.cwd(), 'cerulea-studio/apps/api/schema/blueprint.schema.json'),
    path.resolve(__dirname, '../../schema/blueprint.schema.json'),
  ];
  const schemaPath = candidates.find((p) => fs.existsSync(p));
  let canonicalSchemaVersion = 'unknown';
  let canonicalSchemaSha256 = '';
  let canonicalSections: string[] = [];

  if (schemaPath) {
    const raw = fs.readFileSync(schemaPath);
    canonicalSchemaSha256 = crypto.createHash('sha256').update(raw).digest('hex');
    const parsed = JSON.parse(raw.toString('utf8')) as {
      'x-cerulea'?: { schemaVersion?: string; sections?: string[] };
    };
    canonicalSchemaVersion = parsed['x-cerulea']?.schemaVersion ?? 'unknown';
    canonicalSections = parsed['x-cerulea']?.sections ?? [];
  }

  return {
    schemaVersion: BLUEPRINT_SCHEMA_VERSION,
    canonicalSchemaVersion,
    canonicalSchemaSha256,
    canonicalSections,
    standard: 'Cerulea SRS v1.0',
    sections: [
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
    ],
    floatingPointAllowed: false,
    defaultSubstrate: 'blueprint_native',
    supportedSubstrates: ['blueprint_native', 'wasm', 'evm'],
  };
}
