/**
 * Canonical 12-Section Blueprint Schema (SRS §3.1, BLP-001..024).
 */
export type PrivacyClass = 'open' | 'hash_only' | 'encrypted_payload' | 'external_payload';
export type TransactionClass = 'routine' | 'financial' | 'structural' | 'constitutional';
export type SubstrateTarget = 'native' | 'wasm' | 'evm';
export type BlueprintTypeKind =
  | 'record'
  | 'enum'
  | 'sum'
  | 'list'
  | 'map'
  | 'optional'
  | 'decimal'
  | 'timestamp'
  | 'identity'
  | 'hash'
  | 'reference'
  | 'text'
  | 'integer'
  | 'boolean';

export interface BlueprintTypeDef {
  name: string;
  kind: BlueprintTypeKind;
  scale?: number;
  target?: string;
  variants?: Array<{ name: string; fields?: Array<{ name: string; kind: string; scale?: number }> }>;
  fields?: Array<{ name: string; kind: string; scale?: number }>;
}

export interface BlueprintCollectionField {
  name: string;
  kind: BlueprintTypeKind | string;
  required?: boolean;
  private?: boolean;
  unique?: boolean;
  scale?: number;
}

export interface BlueprintCollectionDef {
  name: string;
  recordType?: string;
  primaryKey?: string;
  secondaryIndexes?: string[];
  fields?: BlueprintCollectionField[];
  privacyClass?: PrivacyClass;
  personalData?: boolean;
  purpose?: string;
  retention?: string;
  lawfulBasis?: 'consent' | { legitimateUse: 'VoluntaryProvision' | 'StateSubsidyOrService' | 'LegalFunction' | 'LegalObligation' | 'JudicialOrder' | 'MedicalEmergency' | 'PublicHealthEmergency' | 'DisasterOrSafety' | 'Employment' };
  consentTracking?: string | boolean;
  erasureRule?: string;
  keyHolders?: string[];
  commitmentField?: string;
  locatorField?: string;
}

export interface BlueprintIdentityDef {
  name: string;
  unit?: string;
  credentials?: string[];
  credentialDefinitions?: Array<{ id: string; issuerUnit?: string; issuerRole?: string; externalAuthority?: string; validityMillis?: number; untilRevoked?: true; attests: string }>;
  delegations?: Array<{ id: string; to: string; scope: string[]; maximumMillis: number; requires?: string }>;
}

export interface BlueprintPermissionDef {
  role: string;
  collection: string;
  read?: boolean;
  create?: boolean;
  update?: boolean;
  delete?: boolean;
  fields?: string[];
  rowFilter?: Record<string, unknown>;
}

export interface BlueprintRuleDef {
  name: string;
  plainSentence: string;
  fix: string;
  collection?: string;
  inputs?: Array<{ name: string; kind: string; scale?: number; target?: string }>;
  kind: 'invariant' | 'precondition';
  formal: Record<string, unknown>;
}

export interface BlueprintActionDef {
  name: string;
  summary?: string;
  moduleId?: string;
  parameters?: Array<{ name: string; kind: string }>;
  preconditions?: string[];
  effects?: Array<Record<string, unknown>>;
  compensation?: Array<Record<string, unknown>>;
  emittedEvents?: string[];
  reads?: Array<string | { collection: string; span: 'exact' | 'prefix' | 'full' }>;
  writes?: Array<string | { collection: string; span: 'exact' | 'prefix' | 'full' }>;
  transactionClass?: TransactionClass;
  permittedRoles?: string[];
}

export interface BlueprintWorkflowDef {
  name: string;
  collection: string;
  stateField: string;
  summary?: string;
  moduleId?: string;
  cycles?: 'allow' | 'forbid';
  initialState?: string;
  terminalStates?: string[];
  states: string[];
  transitions: Array<{ from: string; to: string; guard?: Record<string, unknown>; timerMs?: number; deadlineMs?: number; action?: string; roles?: string[] }>;
  deadlines?: Array<{ id: string; state: string; due: Record<string, unknown>; onMiss: { MoveTo?: string; Run?: string; Emit?: string } }>;
}

export interface BlueprintEventDef {
  name: string;
  fields?: Array<{ name: string; kind: string }>;
}

export interface BlueprintViewDef {
  name: string;
  collection?: string;
  projection?: Array<string | { name: string; value: Record<string, unknown> }>;
  filter?: Record<string, unknown>;
  sort?: Array<{ field: string; direction: 'asc' | 'desc' }>;
  groupBy?: string[];
  limit?: number;
  summary?: string;
  aggregate?: Array<{ name: string; function: 'count' | 'total' | 'smallest' | 'largest'; value?: Record<string, unknown> }>;
  join?: Array<{ collection: string; alias: string; left: string; right: string; kind?: 'matched' | 'optional' }>;
}

export interface BlueprintIntegrationDef {
  providerId: string;
  category?: string;
  environment?: 'test' | 'live';
  enabled?: boolean;
  credentialRef?: string;
  oracleFeed?: string;
  bridgeEndpoint?: string;
  trigger?: string;
  attestationRequired?: boolean;
  attestation?: { signers: number; roles: string[]; credentials?: string[] };
  feed?: { id: string; target: string; recordType: string; refreshMillis: number; attestation: { signers: number; roles: string[]; credentials?: string[] }; summary: string };
  bridge?: { id: string; network: string; direction: 'inbound' | 'outbound' | 'both'; collection: string; attestation: { signers: number; roles: string[]; credentials?: string[] }; summary: string };
  externalTrigger?: { id: string; action: string; attestation: { signers: number; roles: string[]; credentials?: string[] }; summary: string };
}

export interface BlueprintEconomicsDef {
  currency: string;
  revenue: {
    billingModel: 'subscription' | 'metered' | 'hybrid' | 'one-time';
    currency: string;
    trialDays: number;
    meteredRateMinorUnits: number;
    meteredRateScale: 2;
    meteredUnit: string;
    meteredCap: number;
    tiers: Array<{ name: string; monthlyMinorUnits: number; annualMinorUnits: number; scale: 2; limit: string }>;
  };
  payments: { fiatProvider: string; checkoutChoice: 'hosted' | 'invoice' };
}

export interface BlueprintGovernanceDef {
  authority?: { roles: string[]; threshold_percent: number; minimum_voters: number; multi_org?: {
    organisations: Array<{ id: string; roles: string[]; minimum_approvals: number }>;
    required_organisations: number;
  } | null };
  quorum?: Array<{ class: 'Routine' | 'Financial' | 'Structural' | 'Constitutional'; threshold_percent: number; minimum_voters: number; delay_millis: number }>;
  process?: { stages: Array<{ id: string; roles: string[]; duration_millis: number; summary: string }> };
}

export interface BlueprintDocument {
  schemaVersion: string;
  types: BlueprintTypeDef[];
  collections: BlueprintCollectionDef[];
  identities: BlueprintIdentityDef[];
  permissions: BlueprintPermissionDef[];
  rules: BlueprintRuleDef[];
  actions: BlueprintActionDef[];
  workflows: BlueprintWorkflowDef[];
  events: BlueprintEventDef[];
  views: BlueprintViewDef[];
  integrations: BlueprintIntegrationDef[];
  governance: BlueprintGovernanceDef;
  economics?: BlueprintEconomicsDef;
  outcomes?: Array<{ id: string; title?: string; moduleIds?: string[] }>;
  modules?: Array<{ id: string; name?: string; params?: Record<string, unknown> }>;
  links?: Array<{ source: string; target: string; kind: 'requires' | 'feeds' | 'triggers' | 'governs' }>;
  composedBlocks?: Array<{
    id: string;
    moduleId?: string;
    summary?: string;
    inputs?: Array<{ name: string; kind: string; scale?: number; target?: string; summary?: string }>;
    outputs?: Array<{ name: string; kind: string; scale?: number; target?: string; value: Record<string, unknown> }>;
    effects?: Array<Record<string, unknown>>;
    uses?: string[];
  }>;
}

export interface BlueprintValidationFault {
  path: string;
  code: string;
  message: string;
  fix: string;
}

const REQUIRED_SECTIONS = [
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
] as const;
const ARRAY_SECTIONS = REQUIRED_SECTIONS.filter((section) => section !== 'governance');

const VALID_TYPE_KINDS = new Set([
  'record',
  'enum',
  'sum',
  'list',
  'map',
  'optional',
  'decimal',
  'timestamp',
  'identity',
  'hash',
  'reference',
  'text',
  'integer',
  'boolean',
]);

const VALID_TX_CLASSES = new Set(['routine', 'financial', 'structural', 'constitutional']);
const FORBIDDEN_CREDENTIAL_KEYS = new Set([
  'apikey', 'secret', 'secretkey', 'clientsecret', 'password', 'privatekey',
  'credentials', 'token', 'accesstoken', 'refreshtoken', 'bearertoken', 'authorization',
]);

/**
 * Validates a Blueprint document against the 12-section schema (BLP-001..024).
 */
export function validateBlueprintDocument(input: unknown): BlueprintValidationFault[] {
  const faults: BlueprintValidationFault[] = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return [
      {
        path: '$',
        code: 'BLUEPRINT_INVALID_ROOT',
        message: 'The Blueprint must be a JSON object.',
        fix: 'Provide a valid 12-section Blueprint document.',
      },
    ];
  }

  const doc = input as Record<string, unknown>;
  const checkDecimalScale = (field: unknown, path: string) => {
    if (!field || typeof field !== 'object') return;
    const value = field as Record<string, unknown>;
    if (value.kind === 'decimal' && (typeof value.scale !== 'number' || !Number.isInteger(value.scale) || value.scale < 0 || value.scale > 30)) {
      faults.push({
        path: `${path}.scale`,
        code: 'BLUEPRINT_DECIMAL_MISSING_SCALE',
        message: 'Fixed-point decimal field must declare an integer scale from 0 to 30.',
        fix: 'Set an explicit scale on the decimal field (for example, 2 for currency).',
      });
    }
  };
  if (typeof doc.schemaVersion !== 'string' || !doc.schemaVersion.trim()) {
    faults.push({
      path: '$.schemaVersion',
      code: 'BLUEPRINT_MISSING_VERSION',
      message: 'Every Blueprint must carry a schemaVersion.',
      fix: 'Set schemaVersion to "1.0.0".',
    });
  } else if (!SUPPORTED_BLUEPRINT_SCHEMA_VERSIONS.includes(doc.schemaVersion.trim() as BlueprintSchemaVersion)) {
    faults.push({
      path: '$.schemaVersion',
      code: 'BLUEPRINT_UNSUPPORTED_SCHEMA_VERSION',
      message: `Unsupported Blueprint schemaVersion "${doc.schemaVersion}".`,
      fix: `Migrate to one of: ${SUPPORTED_BLUEPRINT_SCHEMA_VERSIONS.join(', ')}.`,
    });
  }

  for (const section of REQUIRED_SECTIONS) {
    if (!(section in doc)) {
      faults.push({
        path: `$.${section}`,
        code: 'BLUEPRINT_MISSING_SECTION',
        message: `Required Blueprint section "${section}" is missing.`,
        fix: `Add the "${section}" section to the Blueprint.`,
      });
    }
  }
  for (const section of ARRAY_SECTIONS) {
    if (section in doc && !Array.isArray(doc[section])) {
      faults.push({
        path: `$.${section}`,
        code: 'BLUEPRINT_INVALID_SECTION',
        message: `Blueprint section "${section}" must be an array.`,
        fix: `Provide an array for "${section}".`,
      });
    }
  }
  if (doc.governance !== undefined && (!doc.governance || typeof doc.governance !== 'object' || Array.isArray(doc.governance))) {
    faults.push({
      path: '$.governance',
      code: 'BLUEPRINT_INVALID_SECTION',
      message: 'Blueprint section "governance" must be an object.',
      fix: 'Provide an object for "governance".',
    });
  }
  if (doc.economics !== undefined && (!doc.economics || typeof doc.economics !== 'object' || Array.isArray(doc.economics))) {
    faults.push({
      path: '$.economics',
      code: 'BLUEPRINT_INVALID_SECTION',
      message: 'Blueprint section "economics" must be an object when present.',
      fix: 'Provide an economics object or omit the section.',
    });
  }
  const requiredElementFields: Partial<Record<(typeof ARRAY_SECTIONS)[number], readonly string[]>> = {
    types: ['name', 'kind'],
    collections: ['name'],
    identities: ['name'],
    permissions: ['role', 'collection'],
    rules: ['name', 'plainSentence', 'fix', 'kind', 'formal'],
    actions: ['name'],
    workflows: ['name', 'collection', 'stateField'],
    events: ['name'],
    views: ['name'],
    integrations: ['providerId'],
  };
  for (const section of ARRAY_SECTIONS) {
    if (!Array.isArray(doc[section])) continue;
    doc[section].forEach((element, index) => {
      const path = `$.${section}[${index}]`;
      if (!element || typeof element !== 'object' || Array.isArray(element)) {
        faults.push({ path, code: 'BLUEPRINT_INVALID_ELEMENT', message: `Every ${section} entry must be an object.`, fix: `Replace this ${section} entry with a typed object.` });
        return;
      }
      const item = element as Record<string, unknown>;
      for (const field of requiredElementFields[section] ?? []) {
        if (typeof item[field] !== 'string' || !item[field].trim()) {
          faults.push({ path: `${path}.${field}`, code: 'BLUEPRINT_ELEMENT_FIELD_REQUIRED', message: `The ${section} entry requires a non-empty ${field}.`, fix: `Set ${field} on this ${section} entry.` });
        }
      }
    });
  }

  // Types validation (BLP-005)
  if (Array.isArray(doc.types)) {
    doc.types.forEach((t, idx) => {
      if (!t || typeof t !== 'object') return;
      const td = t as Record<string, unknown>;
      const kind = typeof td.kind === 'string' ? td.kind.toLowerCase() : '';
      if (['float', 'f32', 'f64', 'double', 'floating'].includes(kind)) {
        faults.push({
          path: `$.types[${idx}].kind`,
          code: 'BLUEPRINT_FLOAT_FORBIDDEN',
          message: `Floating-point type "${String(td.kind)}" is forbidden in a Blueprint.`,
          fix: 'Use "decimal" with an explicit integer scale instead.',
        });
      } else if (kind && !VALID_TYPE_KINDS.has(kind)) {
        faults.push({
          path: `$.types[${idx}].kind`,
          code: 'BLUEPRINT_INVALID_TYPE_KIND',
          message: `Unknown type kind "${String(td.kind)}".`,
          fix: 'Use one of the supported Blueprint type kinds.',
        });
      }
      if (kind === 'decimal' && (typeof td.scale !== 'number' || !Number.isInteger(td.scale) || td.scale < 0 || td.scale > 30)) {
        faults.push({
          path: `$.types[${idx}].scale`,
          code: 'BLUEPRINT_DECIMAL_MISSING_SCALE',
          message: 'Fixed-point decimal type must declare a non-negative integer scale.',
          fix: 'Set an integer scale (e.g. 2 for currency) on the decimal type.',
        });
      }
      if (Array.isArray(td.fields)) td.fields.forEach((field, fieldIndex) => checkDecimalScale(field, `$.types[${idx}].fields[${fieldIndex}]`));
      if (Array.isArray(td.variants)) td.variants.forEach((variant: any, variantIndex: number) => {
        if (Array.isArray(variant?.fields)) variant.fields.forEach((field: unknown, fieldIndex: number) =>
          checkDecimalScale(field, `$.types[${idx}].variants[${variantIndex}].fields[${fieldIndex}]`));
      });
    });
  }

  // Collections & DPDP validation (BLP-006)
  if (Array.isArray(doc.collections)) {
    doc.collections.forEach((col, idx) => {
      if (!col || typeof col !== 'object') return;
      const c = col as Record<string, unknown>;
      if (Array.isArray(c.fields)) c.fields.forEach((field, fieldIndex) => checkDecimalScale(field, `$.collections[${idx}].fields[${fieldIndex}]`));
      if (c.secondaryIndexes !== undefined && !Array.isArray(c.secondaryIndexes)) {
        faults.push({
          path: `$.collections[${idx}].secondaryIndexes`,
          code: 'BLUEPRINT_INVALID_INDEXES',
          message: 'secondaryIndexes must be an array of field names.',
          fix: 'Provide an array of field names for secondaryIndexes.',
        });
      }
      if (c.personalData === true) {
        if (!c.lawfulBasis || (c.lawfulBasis !== 'consent' && (typeof c.lawfulBasis !== 'object' || !c.lawfulBasis || typeof (c.lawfulBasis as Record<string, unknown>).legitimateUse !== 'string'))) {
          faults.push({ path: `$.collections[${idx}].lawfulBasis`, code: 'DPDP_MISSING_LAWFUL_BASIS', message: 'Personal data needs a declared lawful basis.', fix: 'Choose consent or a named legitimate-use category.' });
        }
        if (!c.purpose) {
          faults.push({
            path: `$.collections[${idx}].purpose`,
            code: 'DPDP_MISSING_PURPOSE',
            message: 'Personal data collection is missing a purpose declaration.',
            fix: 'Declare the processing purpose on the collection.',
          });
        }
        if (!c.retention) {
          faults.push({
            path: `$.collections[${idx}].retention`,
            code: 'DPDP_MISSING_RETENTION',
            message: 'Personal data collection is missing a retention rule.',
            fix: 'Set a retention period on the collection.',
          });
        }
        if (c.lawfulBasis === 'consent' && (typeof c.consentTracking !== 'string' || !c.consentTracking.trim())) {
          faults.push({
            path: `$.collections[${idx}].consentTracking`,
            code: 'DPDP_MISSING_CONSENT',
            message: 'Consent-based personal data requires a named consent rule.',
            fix: 'Set consentTracking to the id of an executable consent rule.',
          });
        }
        if (!c.erasureRule && !c.erasure_rule) {
          faults.push({
            path: `$.collections[${idx}].erasureRule`,
            code: 'DPDP_MISSING_ERASURE',
            message: 'Personal data collection is missing an erasure rule.',
            fix: 'Specify an erasureRule on the collection.',
          });
        }
      }
    });
  }

  // Identities delegation scope & expiry (BLP-007)
  if (Array.isArray(doc.identities)) {
    doc.identities.forEach((idItem, idx) => {
      if (!idItem || typeof idItem !== 'object') return;
      const ident = idItem as Record<string, unknown>;
      if (Array.isArray(ident.delegations)) {
        ident.delegations.forEach((del, dIdx) => {
          if (!del || typeof del !== 'object') return;
          const d = del as Record<string, unknown>;
          if (typeof d.id !== 'string' || !d.id.trim() || typeof d.to !== 'string' || !d.to.trim()
            || !Array.isArray(d.scope) || d.scope.length === 0 || !d.scope.every((action: unknown) => typeof action === 'string' && action.trim())
            || !Number.isSafeInteger(d.maximumMillis) || (d.maximumMillis as number) <= 0) {
            faults.push({
              path: `$.identities[${idx}].delegations[${dIdx}]`,
              code: 'BLUEPRINT_DELEGATION_INCOMPLETE',
              message: 'Delegation requires an id, receiving role, action scope, and positive maximum duration.',
              fix: 'Declare id, to, scope as action names, and maximumMillis.',
            });
          }
        });
      }
    });
  }

  if (Array.isArray(doc.permissions)) doc.permissions.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
    const filter = (raw as Record<string, unknown>).rowFilter;
    if (filter !== undefined && (!filter || typeof filter !== 'object' || Array.isArray(filter) || Object.keys(filter).length !== 1)) {
      faults.push({ path: `$.permissions[${index}].rowFilter`, code: 'BLUEPRINT_ROW_FILTER_UNTYPED', message: 'A row filter needs one typed predicate expression.', fix: 'Declare a typed expression that evaluates to a boolean.' });
    }
  });

  // Declarative views must carry typed query parts all the way to the chain (BLP-013).
  if (Array.isArray(doc.views)) doc.views.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
    const view = raw as Record<string, unknown>;
    const base = `$.views[${index}]`;
    const fault = (path: string, message: string, fix: string) =>
      faults.push({ path, code: 'BLUEPRINT_VIEW_UNTYPED', message, fix });
    const expression = (value: unknown) => !!value && typeof value === 'object'
      && !Array.isArray(value) && Object.keys(value).length === 1;
    if (view.filter !== undefined && !expression(view.filter)) {
      fault(`${base}.filter`, 'A view filter needs one typed predicate expression.', 'Declare one expression variant.');
    }
    if (view.projection !== undefined) {
      if (!Array.isArray(view.projection)) {
        fault(`${base}.projection`, 'Projection must be a list of fields or typed expressions.', 'Use a projection array.');
      } else view.projection.forEach((item, position) => {
        if (typeof item === 'string' && item.trim()) return;
        if (item && typeof item === 'object' && !Array.isArray(item)
          && typeof item.name === 'string' && item.name.trim() && expression(item.value)) return;
        fault(`${base}.projection[${position}]`, 'A computed projection needs a name and typed value.', 'Declare {name, value} with one expression variant.');
      });
    }
    if (view.join !== undefined) {
      if (!Array.isArray(view.join)) {
        fault(`${base}.join`, 'Joins must be typed declarations.', 'Use an array with collection, alias, left, right and kind.');
      } else view.join.forEach((item, position) => {
        if (item && typeof item === 'object' && !Array.isArray(item)
          && ['collection', 'alias', 'left', 'right'].every((key) => typeof item[key] === 'string' && item[key].trim())
          && (item.kind === undefined || item.kind === 'matched' || item.kind === 'optional')) return;
        fault(`${base}.join[${position}]`, 'A join needs a collection, alias and both field paths.', 'Declare a matched or optional typed join.');
      });
    }
    if (view.aggregate !== undefined) {
      if (!Array.isArray(view.aggregate)) {
        fault(`${base}.aggregate`, 'Aggregates must be typed declarations.', 'Use an array of named functions and value expressions.');
      } else view.aggregate.forEach((item, position) => {
        if (item && typeof item === 'object' && !Array.isArray(item)
          && typeof item.name === 'string' && item.name.trim()
          && ['count', 'total', 'smallest', 'largest'].includes(String(item.function))
          && (item.function === 'count' ? item.value === undefined : expression(item.value))) return;
        fault(`${base}.aggregate[${position}]`, 'An aggregate needs a name, function and typed value except for count.', 'Declare count, total, smallest or largest with a typed value where required.');
      });
    }
    if (view.groupBy !== undefined && (!Array.isArray(view.groupBy)
      || !view.groupBy.every((field: unknown) => typeof field === 'string' && field.trim()))) {
      fault(`${base}.groupBy`, 'Group fields must be named.', 'Use an array of result field names.');
    }
    if (view.limit !== undefined && (!Number.isSafeInteger(view.limit) || (view.limit as number) < 0
      || (view.limit as number) > 4294967295)) {
      fault(`${base}.limit`, 'View limit must be a bounded whole number.', 'Use a whole number from 0 to 4294967295.');
    }
  });

  // Actions transactionClass validation (BLP-010)
  if (Array.isArray(doc.actions)) {
    doc.actions.forEach((act, idx) => {
      if (!act || typeof act !== 'object') return;
      const a = act as Record<string, unknown>;
      if (a.transactionClass !== undefined && !VALID_TX_CLASSES.has(String(a.transactionClass))) {
        faults.push({
          path: `$.actions[${idx}].transactionClass`,
          code: 'BLUEPRINT_INVALID_TX_CLASS',
          message: `Invalid transactionClass "${String(a.transactionClass)}".`,
          fix: 'Use one of: routine, financial, structural, constitutional.',
        });
      }
    });
  }

  // Reusable blocks carry executable effects and typed outputs (BLP-018).
  if (Array.isArray(doc.composedBlocks) && (doc.schemaVersion === '1.1.0' || doc.schemaVersion === '1.2.0')) {
    doc.composedBlocks.forEach((raw, index) => {
      const path = `$.composedBlocks[${index}]`;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        faults.push({ path, code: 'BLUEPRINT_BLOCK_INVALID', message: 'A reusable block must be an object.', fix: 'Declare its id, typed inputs and outputs, and effects.' });
        return;
      }
      const block = raw as Record<string, unknown>;
      if (typeof block.id !== 'string' || !block.id.trim()) {
        faults.push({ path: `${path}.id`, code: 'BLUEPRINT_BLOCK_ID_REQUIRED', message: 'A reusable block needs an id.', fix: 'Name the block.' });
      }
      if (!Array.isArray(block.inputs) || !Array.isArray(block.outputs) || !Array.isArray(block.effects)) {
        faults.push({ path, code: 'BLUEPRINT_BLOCK_BODY_REQUIRED', message: 'A reusable block needs typed inputs, typed outputs, and an effect sequence.', fix: 'Declare inputs, outputs, and effects as arrays.' });
      }
      if (block.uses !== undefined) {
        faults.push({ path: `${path}.uses`, code: 'BLUEPRINT_BLOCK_USES_UNTYPED', message: 'A block dependency must carry typed arguments.', fix: 'Use a RunBlock effect instead of uses.' });
      }
      if (Array.isArray(block.outputs)) block.outputs.forEach((rawOutput, outputIndex) => {
        const output = rawOutput && typeof rawOutput === 'object' && !Array.isArray(rawOutput) ? rawOutput as Record<string, unknown> : {};
        if (typeof output.name !== 'string' || !output.name.trim() || typeof output.kind !== 'string' || !output.kind.trim() || !output.value || typeof output.value !== 'object' || Array.isArray(output.value)) {
          faults.push({ path: `${path}.outputs[${outputIndex}]`, code: 'BLUEPRINT_BLOCK_OUTPUT_UNTYPED', message: 'A block output needs a name, type, and value expression.', fix: 'Define name, kind, and typed value.' });
        }
      });
    });
  }

  // Integrations must withhold credentials from the Blueprint (BLP-014)
  if (Array.isArray(doc.integrations)) {
    const checkCredentialKeys = (value: unknown, path: string) => {
      if (Array.isArray(value)) {
        value.forEach((item, index) => checkCredentialKeys(item, `${path}[${index}]`));
      } else if (value && typeof value === 'object') {
        for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
          const fieldPath = `${path}.${key}`;
          const declaredCredentialIds = key === 'credentials' && path.endsWith('.attestation')
            && Array.isArray(nested) && nested.every((id) => typeof id === 'string' && id.trim().length > 0);
          if (!declaredCredentialIds && FORBIDDEN_CREDENTIAL_KEYS.has(key.replace(/[_-]/g, '').toLowerCase())) {
          faults.push({
            path: fieldPath,
            code: 'BLUEPRINT_CREDENTIALS_FORBIDDEN',
            message: `Credentials field "${key}" must be withheld from the Blueprint.`,
            fix: 'Store integration credentials in Cerulea APIs rather than the Blueprint.',
          });
          } else {
            checkCredentialKeys(nested, fieldPath);
          }
        }
      }
    };
    doc.integrations.forEach((integration, index) => checkCredentialKeys(integration, `$.integrations[${index}]`));
  }

  // Government governance must name participating organisations (BLP-015)
  if (doc.governance && typeof doc.governance === 'object' && !Array.isArray(doc.governance)) {
    const gov = doc.governance as Record<string, unknown>;
    if ((gov.division === 'government' || gov.government === true) && (!Array.isArray(gov.organisations) || gov.organisations.length === 0)) {
      faults.push({
        path: '$.governance.organisations',
        code: 'BLUEPRINT_GOV_ORGS_REQUIRED',
        message: 'A Government Blueprint must name every organisation required for structural changes.',
        fix: 'Add at least one organisation to governance.organisations.',
      });
    }
  }

  // Economics validation: fiat-only, no token/gas/staking/wallet fields (BLP-016)
  if (doc.economics !== undefined && doc.economics !== null) {
    if (typeof doc.economics !== 'object' || Array.isArray(doc.economics)) {
      faults.push({
        path: '$.economics',
        code: 'ECONOMICS_INVALID_OBJECT',
        message: 'The Economics section must be an object when present.',
        fix: 'Provide fiat revenue and payment fields or omit the Economics section.',
      });
    } else {
      const econ = doc.economics as Record<string, unknown>;
      for (const key of Object.keys(econ)) {
        if (!['currency', 'revenue', 'payments'].includes(key)) {
          faults.push({ path: `$.economics.${key}`, code: 'ECONOMICS_FIELD_UNTYPED', message: 'The Economics field has no typed fiat representation.', fix: 'Use currency, revenue, or payments.' });
        }
      }
      const forbiddenEconKeys = [
        'tokenSymbol',
        'nativeToken',
        'gasPrice',
        'gasPolicy',
        'staking',
        'slashing',
        'treasuryWallet',
        'walletAddress',
        'erc20',
        'cryptoTokens',
      ];
      for (const fk of forbiddenEconKeys) {
        if (fk in econ && econ[fk] !== undefined && econ[fk] !== null && econ[fk] !== false && econ[fk] !== '') {
          faults.push({
            path: `$.economics.${fk}`,
            code: 'ECONOMICS_FORBIDDEN_TOKEN_FIELD',
            message: `Economics field "${fk}" is forbidden because Cerulea operates with no token.`,
            fix: 'Remove token, gas, staking, and wallet fields; use fiat billing fields only.',
          });
        }
      }
      if (econ.currency !== undefined) {
        const cur = String(econ.currency).trim().toUpperCase();
        const nonFiat = new Set(['ETH', 'BTC', 'SOL', 'CER', 'USDT', 'USDC', 'BNB', 'MATIC', 'DOT', 'AVAX']);
        if (!/^[A-Z]{3}$/.test(cur) || nonFiat.has(cur)) {
          faults.push({
            path: '$.economics.currency',
            code: 'ECONOMICS_NON_FIAT_CURRENCY',
            message: `Economics currency "${String(econ.currency)}" must be a 3-letter ISO fiat currency code.`,
            fix: 'Set currency to a fiat currency such as USD, EUR, GBP, or INR.',
          });
        }
      }
      if (econ.revenue !== undefined || econ.payments !== undefined) {
        const revenue = econ.revenue as Record<string, unknown> | null;
        const payments = econ.payments as Record<string, unknown> | null;
        if (!revenue || typeof revenue !== 'object' || Array.isArray(revenue)) {
          faults.push({ path: '$.economics.revenue', code: 'ECONOMICS_REVENUE_MISSING', message: 'Fiat revenue terms are missing.', fix: 'Declare a typed revenue model.' });
        } else {
          if (revenue.currency !== econ.currency) {
            faults.push({ path: '$.economics.revenue.currency', code: 'ECONOMICS_CURRENCY_MISMATCH', message: 'Revenue currency differs from the unit of account.', fix: 'Use the same fiat currency in both fields.' });
          }
          if (!['subscription', 'metered', 'hybrid', 'one-time'].includes(String(revenue.billingModel))) {
            faults.push({ path: '$.economics.revenue.billingModel', code: 'ECONOMICS_BILLING_MODEL_INVALID', message: 'The billing model is invalid.', fix: 'Choose subscription, metered, hybrid, or one-time.' });
          }
          for (const key of ['trialDays', 'meteredCap', 'meteredRateMinorUnits'] as const) {
            if (typeof revenue[key] !== 'number' || !Number.isSafeInteger(Number(revenue[key])) || Number(revenue[key]) < 0) {
              faults.push({ path: `$.economics.revenue.${key}`, code: 'ECONOMICS_AMOUNT_INVALID', message: 'The amount must be a non-negative exact integer.', fix: 'Save a whole number of minor currency units.' });
            }
          }
          if (revenue.meteredRateScale !== 2) {
            faults.push({ path: '$.economics.revenue.meteredRateScale', code: 'ECONOMICS_SCALE_INVALID', message: 'The metered rate scale must be explicit.', fix: 'Set scale to 2 for Studio fiat amounts.' });
          }
          if (!Array.isArray(revenue.tiers)) {
            faults.push({ path: '$.economics.revenue.tiers', code: 'ECONOMICS_TIERS_INVALID', message: 'Pricing tiers must be a list.', fix: 'Supply a list of typed pricing tiers.' });
          } else revenue.tiers.forEach((rawTier, index) => {
            const tier = rawTier as Record<string, unknown> | null;
            if (!tier || typeof tier !== 'object' || Array.isArray(tier)) {
              faults.push({ path: `$.economics.revenue.tiers[${index}]`, code: 'ECONOMICS_TIER_INVALID', message: 'The pricing tier must be an object.', fix: 'Supply a named tier with exact minor-unit prices.' });
              return;
            }
            for (const key of ['monthlyMinorUnits', 'annualMinorUnits'] as const) {
              if (typeof tier[key] !== 'number' || !Number.isSafeInteger(Number(tier[key])) || Number(tier[key]) < 0) {
                faults.push({ path: `$.economics.revenue.tiers[${index}].${key}`, code: 'ECONOMICS_AMOUNT_INVALID', message: 'The tier price must be exact minor units.', fix: 'Use a non-negative integer price.' });
              }
            }
            if (tier.scale !== 2) {
              faults.push({ path: `$.economics.revenue.tiers[${index}].scale`, code: 'ECONOMICS_SCALE_INVALID', message: 'The tier price scale must be 2.', fix: 'Set scale to 2.' });
            }
          });
        }
        if (!payments || typeof payments !== 'object' || Array.isArray(payments)
          || typeof payments.fiatProvider !== 'string' || !payments.fiatProvider.trim()
          || !['hosted', 'invoice'].includes(String(payments.checkoutChoice))) {
          faults.push({ path: '$.economics.payments', code: 'ECONOMICS_PAYMENTS_INVALID', message: 'Fiat payment terms are invalid.', fix: 'Select a provider and hosted or invoice checkout without credentials.' });
        }
      }
    }
  }

  // Outcomes, modules, and links carried inside Blueprint for all 4 disclosure levels (BLP-023)
  for (const listKey of ['outcomes', 'modules', 'links'] as const) {
    if (doc[listKey] !== undefined && !Array.isArray(doc[listKey])) {
      faults.push({
        path: `$.${listKey}`,
        code: 'BLUEPRINT_INVALID_SECTION',
        message: `Blueprint field "${listKey}" must be an array when present.`,
        fix: `Provide an array for "${listKey}".`,
      });
    }
  }
  if (Array.isArray(doc.links)) {
    const validLinkKinds = new Set(['requires', 'feeds', 'triggers', 'governs']);
    doc.links.forEach((lnk, idx) => {
      if (!lnk || typeof lnk !== 'object') return;
      const kind = String((lnk as Record<string, unknown>).kind ?? '');
      if (!validLinkKinds.has(kind)) {
        faults.push({
          path: `$.links[${idx}].kind`,
          code: 'BLUEPRINT_INVALID_LINK_KIND',
          message: `Link kind "${kind}" is invalid; expected requires, feeds, triggers, or governs.`,
          fix: 'Use one of: requires, feeds, triggers, governs.',
        });
      }
    });
  }

  // Reject floating-point numbers anywhere in the Blueprint (BLP-005)
  const checkNoFloat = (val: unknown, currentPath: string) => {
    if (typeof val === 'number') {
      if (!Number.isFinite(val) || !Number.isInteger(val)) {
        faults.push({
          path: currentPath,
          code: 'BLUEPRINT_FLOAT_FORBIDDEN',
          message: 'Floating-point numbers never appear in a Blueprint.',
          fix: 'Use an integer or fixed-point decimal with an explicit integer scale.',
        });
      }
      return;
    }
    if (Array.isArray(val)) {
      val.forEach((item, idx) => checkNoFloat(item, `${currentPath}[${idx}]`));
      return;
    }
    if (val && typeof val === 'object') {
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        checkNoFloat(v, `${currentPath}.${k}`);
      }
    }
  };
  checkNoFloat(doc, '$');

  return faults;
}

export const SUPPORTED_BLUEPRINT_SCHEMA_VERSIONS = ['1.0.0', '1.1.0', '1.2.0'] as const;
export type BlueprintSchemaVersion = (typeof SUPPORTED_BLUEPRINT_SCHEMA_VERSIONS)[number];

export interface BlueprintMigrationResult {
  ok: boolean;
  direction: 'forward' | 'rollback' | 'none';
  fromVersion: string;
  toVersion: string;
  document?: BlueprintDocument;
  error?: BlueprintValidationFault;
}

/**
 * Migrates a Blueprint document forward or in rollback between supported schema versions (BLP-003).
 */
export function migrateBlueprintSchema(input: unknown, targetVersion: string): BlueprintMigrationResult {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {
      ok: false,
      direction: 'none',
      fromVersion: '',
      toVersion: targetVersion,
      error: {
        path: '$',
        code: 'BLUEPRINT_INVALID_ROOT',
        message: 'The Blueprint must be a JSON object.',
        fix: 'Provide a valid Blueprint document before migrating.',
      },
    };
  }

  const raw = JSON.parse(JSON.stringify(input)) as Record<string, unknown>;
  const fromVersion = typeof raw.schemaVersion === 'string' ? raw.schemaVersion.trim() : '';
  const fromIdx = SUPPORTED_BLUEPRINT_SCHEMA_VERSIONS.indexOf(fromVersion as BlueprintSchemaVersion);
  const toIdx = SUPPORTED_BLUEPRINT_SCHEMA_VERSIONS.indexOf(targetVersion as BlueprintSchemaVersion);

  if (fromIdx === -1) {
    return {
      ok: false,
      direction: 'none',
      fromVersion,
      toVersion: targetVersion,
      error: {
        path: '$.schemaVersion',
        code: 'BLUEPRINT_UNSUPPORTED_SCHEMA_VERSION',
        message: `Unsupported source schemaVersion "${fromVersion}".`,
        fix: `Use one of: ${SUPPORTED_BLUEPRINT_SCHEMA_VERSIONS.join(', ')}.`,
      },
    };
  }

  if (toIdx === -1) {
    return {
      ok: false,
      direction: 'none',
      fromVersion,
      toVersion: targetVersion,
      error: {
        path: '$.schemaVersion',
        code: 'BLUEPRINT_UNSUPPORTED_SCHEMA_VERSION',
        message: `Unsupported target schemaVersion "${targetVersion}".`,
        fix: `Migrate to one of: ${SUPPORTED_BLUEPRINT_SCHEMA_VERSIONS.join(', ')}.`,
      },
    };
  }

  if (fromIdx === toIdx) {
    return {
      ok: true,
      direction: 'none',
      fromVersion,
      toVersion: targetVersion,
      document: raw as unknown as BlueprintDocument,
    };
  }

  if (fromVersion === '1.0.0' && targetVersion === '1.1.0') {
    if (Array.isArray(raw.collections)) {
      raw.collections = raw.collections.map((c) => {
        if (!c || typeof c !== 'object') return c;
        const col = { ...(c as Record<string, unknown>) };
        if (col.erasure_rule && !col.erasureRule) {
          col.erasureRule = col.erasure_rule;
          delete col.erasure_rule;
        }
        return col;
      });
    }
    if (!Array.isArray(raw.outcomes)) raw.outcomes = [];
    if (!Array.isArray(raw.modules)) raw.modules = [];
    if (!Array.isArray(raw.links)) raw.links = [];
    raw.schemaVersion = '1.1.0';
    return {
      ok: true,
      direction: 'forward',
      fromVersion,
      toVersion: targetVersion,
      document: raw as unknown as BlueprintDocument,
    };
  }

  if (fromVersion === '1.0.0' && targetVersion === '1.2.0') {
    const migrated = migrateBlueprintSchema(raw, '1.1.0');
    if (!migrated.ok || !migrated.document) return { ...migrated, toVersion: targetVersion };
    const result = migrateBlueprintSchema(migrated.document, targetVersion);
    return { ...result, fromVersion };
  }

  if (fromVersion === '1.1.0' && targetVersion === '1.2.0') {
    raw.schemaVersion = '1.2.0';
    return { ok: true, direction: 'forward', fromVersion, toVersion: targetVersion, document: raw as unknown as BlueprintDocument };
  }

  if (fromVersion === '1.2.0') {
    const collections = Array.isArray(raw.collections) ? raw.collections : [];
    const privateAt = collections.findIndex((entry: any) => entry && typeof entry === 'object'
      && Array.isArray(entry.fields) && entry.fields.some((field: any) => field?.private === true));
    if (privateAt >= 0) {
      return { ok: false, direction: 'rollback', fromVersion, toVersion: targetVersion,
        error: { path: `$.collections[${privateAt}].fields`, code: 'BLUEPRINT_ROLLBACK_WOULD_LOSE_DATA',
          message: 'Schema 1.1 cannot carry encrypted field declarations.',
          fix: 'Remove the private field declarations explicitly before rolling back.' } };
    }
    raw.schemaVersion = '1.1.0';
    if (targetVersion === '1.1.0') {
      return { ok: true, direction: 'rollback', fromVersion, toVersion: targetVersion, document: raw as unknown as BlueprintDocument };
    }
    const migrated = migrateBlueprintSchema(raw, targetVersion);
    return { ...migrated, fromVersion };
  }

  // Rollback 1.1.0 -> 1.0.0
  for (const section of ['outcomes', 'modules', 'links'] as const) {
    if (Array.isArray(raw[section]) && raw[section].length > 0) {
      return {
        ok: false,
        direction: 'rollback',
        fromVersion,
        toVersion: targetVersion,
        error: {
          path: `$.${section}`,
          code: 'BLUEPRINT_ROLLBACK_WOULD_LOSE_DATA',
          message: `Schema 1.0 cannot carry selected ${section}.`,
          fix: `Remove the ${section} selections explicitly before rolling back.`,
        },
      };
    }
  }
  for (const section of ['types', 'collections'] as const) {
    const entries = Array.isArray(raw[section]) ? raw[section] : [];
    const index = entries.findIndex((entry: any) => entry && typeof entry === 'object' && entry.moduleId !== undefined);
    if (index >= 0) {
      return {
        ok: false,
        direction: 'rollback',
        fromVersion,
        toVersion: targetVersion,
        error: {
          path: `$.${section}[${index}].moduleId`,
          code: 'BLUEPRINT_ROLLBACK_WOULD_LOSE_DATA',
          message: 'Schema 1.0 cannot carry module contribution provenance.',
          fix: 'Remove the module contribution explicitly before rolling back.',
        },
      };
    }
  }
  if (Array.isArray(raw.outcomes) && raw.outcomes.length === 0) delete raw.outcomes;
  if (Array.isArray(raw.modules) && raw.modules.length === 0) delete raw.modules;
  if (Array.isArray(raw.links) && raw.links.length === 0) delete raw.links;
  raw.schemaVersion = '1.0.0';
  return {
    ok: true,
    direction: 'rollback',
    fromVersion,
    toVersion: targetVersion,
    document: raw as unknown as BlueprintDocument,
  };
}
