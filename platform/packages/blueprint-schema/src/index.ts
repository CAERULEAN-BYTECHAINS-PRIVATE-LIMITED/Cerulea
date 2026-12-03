/**
 * Canonical 12-Section Blueprint Schema (SRS §3.1, BLP-001..005, BLP-024).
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
