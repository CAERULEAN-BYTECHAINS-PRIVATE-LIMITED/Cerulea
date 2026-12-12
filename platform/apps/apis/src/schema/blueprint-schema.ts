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
  consentTracking?: boolean;
  erasureRule?: string;
}

export interface BlueprintIdentityDef {
  name: string;
  unit?: string;
  credentials?: string[];
  delegations?: Array<{ to: string; scope: string; expiresAt: string }>;
}

export interface BlueprintPermissionDef {
  role: string;
  collection: string;
  read?: boolean;
  create?: boolean;
  update?: boolean;
  delete?: boolean;
  fields?: string[];
  rowFilter?: string;
}

export interface BlueprintRuleDef {
  name: string;
  plainSentence: string;
  kind?: 'invariant' | 'precondition';
  formal?: Record<string, unknown> | string;
}

export interface BlueprintActionDef {
  name: string;
  parameters?: Array<{ name: string; kind: string }>;
  preconditions?: string[];
  effects?: Array<Record<string, unknown>>;
  emittedEvents?: string[];
  reads?: Array<string | { collection: string; span: 'exact' | 'prefix' | 'full' }>;
  writes?: Array<string | { collection: string; span: 'exact' | 'prefix' | 'full' }>;
  transactionClass?: TransactionClass;
  permittedRoles?: string[];
}

export interface BlueprintWorkflowDef {
  name: string;
  initialState?: string;
  terminalStates?: string[];
  states: string[];
  transitions: Array<{ from: string; to: string; guard?: string; timerMs?: number; deadlineMs?: number }>;
}

export interface BlueprintEventDef {
  name: string;
  fields?: Array<{ name: string; kind: string }>;
}

export interface BlueprintViewDef {
  name: string;
  collection?: string;
  projection?: string[];
  filter?: Record<string, unknown>;
  sort?: Array<{ field: string; direction: 'asc' | 'desc' }>;
  aggregate?: string;
  join?: string;
}

export interface BlueprintIntegrationDef {
  providerId: string;
  category?: string;
  oracleFeed?: string;
  bridgeEndpoint?: string;
  trigger?: string;
  attestationRequired?: boolean;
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
  governance: Record<string, unknown>;
  economics?: Record<string, unknown>;
  outcomes?: Array<{ id: string; title?: string; moduleIds?: string[] }>;
  modules?: Array<{ id: string; name?: string; params?: Record<string, unknown> }>;
  links?: Array<{ source: string; target: string; kind: 'requires' | 'feeds' | 'triggers' | 'governs' }>;
  composedBlocks?: Array<{ id: string; inputs?: Array<{ name: string; kind: string }>; outputs?: Array<{ name: string; kind: string }>; uses?: string[] }>;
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
    rules: ['name', 'plainSentence'],
    actions: ['name'],
    workflows: ['name'],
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
        if (c.consentTracking !== true) {
          faults.push({
            path: `$.collections[${idx}].consentTracking`,
            code: 'DPDP_MISSING_CONSENT',
            message: 'Personal data collection requires consent tracking.',
            fix: 'Enable consentTracking on the collection.',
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
          if (!d.scope || !d.expiresAt) {
            faults.push({
              path: `$.identities[${idx}].delegations[${dIdx}]`,
              code: 'BLUEPRINT_DELEGATION_INCOMPLETE',
              message: 'Delegation chain entry must declare both scope and expiresAt.',
              fix: 'Specify scope and expiresAt on every delegation entry.',
            });
          }
        });
      }
    });
  }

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

  // Integrations must withhold credentials from the Blueprint (BLP-014)
  if (Array.isArray(doc.integrations)) {
    const checkCredentialKeys = (value: unknown, path: string) => {
      if (Array.isArray(value)) {
        value.forEach((item, index) => checkCredentialKeys(item, `${path}[${index}]`));
      } else if (value && typeof value === 'object') {
        for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
          const fieldPath = `${path}.${key}`;
          if (FORBIDDEN_CREDENTIAL_KEYS.has(key.replace(/[_-]/g, '').toLowerCase())) {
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

export const SUPPORTED_BLUEPRINT_SCHEMA_VERSIONS = ['1.0.0', '1.1.0'] as const;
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

  // Rollback 1.1.0 -> 1.0.0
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
