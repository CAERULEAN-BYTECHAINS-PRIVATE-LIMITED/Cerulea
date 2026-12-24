import type { ApisStore } from '../db/store.js';

export type ModuleDomainId =
  | 'identity-access'
  | 'wallets-payments'
  | 'tokens-assets'
  | 'defi-finance'
  | 'nft-media'
  | 'governance-treasury'
  | 'data-logic-interop'
  | 'comms-integrations'
  | 'security-compliance-ops'
  | 'verticals';

export type ModuleBackendStatus = 'implemented' | 'preset' | 'schema_only';

export interface RawModuleParamProperty {
  type?: string | string[];
  default?: unknown;
  enum?: unknown[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  description?: string;
  items?: RawModuleParamProperty;
  properties?: Record<string, RawModuleParamProperty>;
  required?: string[];
}

export interface RawModuleFieldSpec {
  name: string;
  type: string;
  required?: boolean;
  default?: unknown;
  enum?: unknown[];
  min?: number;
  max?: number;
  description?: string;
}

export interface ModuleParamSchema {
  type?: string;
  properties?: Record<string, RawModuleParamProperty>;
  required?: string[];
  additionalProperties?: boolean;
  fields?: RawModuleFieldSpec[];
}

export interface EntityPresetField {
  name: string;
  type: string;
  format?: string;
  required?: boolean;
  unique?: boolean;
  private?: boolean;
  enum?: string[];
}

export interface EntityPreset {
  name: string;
  fields: EntityPresetField[];
}

export interface RawSeedModule {
  moduleId: string;
  title: string;
  projectType: string;
  category: string;
  division?: string;
  tags?: string[];
  blurb?: string;
  longDescription?: string;
  dependsOn?: string[];
  recommends?: string[];
  reasonByDepId?: Record<string, string>;
  configSchema?: ModuleParamSchema;
}

export interface ModuleActionContext {
  store: ApisStore;
  deploymentId: string;
  actorId: string;
}

export interface ModuleActionResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    fix?: string;
  };
}

export type ModuleActionFn = (
  ctx: ModuleActionContext,
  input: unknown,
) => Promise<ModuleActionResult>;

export interface ModuleBackendHandler {
  moduleId: string;
  domain: ModuleDomainId;
  summary: string;
  actions: Record<string, ModuleActionFn>;
}

export interface StudioModuleDefinition {
  moduleId: string;
  title: string;
  projectType: string;
  rawCategory: string;
  domain: ModuleDomainId;
  division: string | null;
  tags: string[];
  blurb: string;
  longDescription: string;
  dependsOn: string[];
  recommends: string[];
  reasonByDepId: Record<string, string>;
  paramSchema: ModuleParamSchema | null;
  entityPresets: EntityPreset[];
  backendStatus: ModuleBackendStatus;
  supportedActions: string[];
}

export interface ModuleParamIssue {
  path: string;
  message: string;
}

export interface ModuleParamValidationResult {
  valid: boolean;
  issues: ModuleParamIssue[];
}

export interface ModuleClosureResult {
  requested: string[];
  ordered: string[];
  addedDependencies: string[];
  missingIds: string[];
  cycles: string[][];
}

export interface ModuleBlueprintContribution {
  moduleIds: string[];
  collections: Array<{
    name: string;
    sourceModuleId: string;
    fields: Array<{
      name: string;
      type: string;
      format?: string;
      required?: boolean;
      unique?: boolean;
      private?: boolean;
    }>;
  }>;
  actions: Array<{
    moduleId: string;
    action: string;
  }>;
  missingIds: string[];
}

export interface ModuleSummary {
  total: number;
  byDomain: Record<ModuleDomainId, number>;
  byBackendStatus: Record<ModuleBackendStatus, number>;
  byProjectType: Record<string, number>;
  byDivision: Record<string, number>;
  withEntityPresets: number;
  withParamSchema: number;
  withDependencies: number;
}
