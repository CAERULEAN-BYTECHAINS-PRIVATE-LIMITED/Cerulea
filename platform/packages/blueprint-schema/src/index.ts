/**
 * Canonical 12-Section Blueprint Schema (SRS §3.1, BLP-001..006, BLP-024).
 */
export type PrivacyClass = 'open' | 'hash_only' | 'encrypted_payload' | 'external_payload';
export type TransactionClass = 'routine' | 'financial' | 'structural' | 'constitutional';
export type SubstrateTarget = 'native' | 'wasm' | 'evm';

export interface BlueprintDocument {
  schemaVersion: string;
  types: unknown[];
  collections: Array<{
    name: string;
    privacyClass?: PrivacyClass;
    personalData?: boolean;
    purpose?: string;
    retention?: string;
    consentTracking?: boolean;
    erasureRule?: string;
  }>;
  identities: Array<{ name: string; unit?: string }>;
  permissions: Array<{ role: string; collection: string; read?: boolean; create?: boolean; update?: boolean; delete?: boolean }>;
  rules: Array<{ name: string; plainSentence: string; formal?: unknown }>;
  actions: Array<{
    name: string;
    reads?: Array<string | { collection: string; span: 'exact' | 'prefix' | 'full' }>;
    writes?: Array<string | { collection: string; span: 'exact' | 'prefix' | 'full' }>;
    transactionClass?: TransactionClass;
  }>;
  workflows: unknown[];
  events: unknown[];
  views: unknown[];
  integrations: unknown[];
  governance: Record<string, unknown>;
  economics?: Record<string, unknown>;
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

/**
 * Validates a Blueprint document against the 12-section schema (BLP-001..006, BLP-024).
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
  if (typeof doc.schemaVersion !== 'string' || !doc.schemaVersion.trim()) {
    faults.push({
      path: '$.schemaVersion',
      code: 'BLUEPRINT_MISSING_VERSION',
      message: 'Every Blueprint must carry a schemaVersion.',
      fix: 'Set schemaVersion to "1.0.0".',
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

  if (Array.isArray(doc.collections)) {
    doc.collections.forEach((col, idx) => {
      if (!col || typeof col !== 'object') return;
      const c = col as Record<string, unknown>;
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

  return faults;
}
