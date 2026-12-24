import { ALL_MODULE_DOMAINS } from './catalogue.js';
import { commsIntegrationsModules } from './domains/comms-integrations/index.js';
import { dataLogicInteropModules } from './domains/data-logic-interop/index.js';
import { defiFinanceModules } from './domains/defi-finance/index.js';
import { governanceTreasuryModules } from './domains/governance-treasury/index.js';
import { identityAccessModules } from './domains/identity-access/index.js';
import { nftMediaModules } from './domains/nft-media/index.js';
import { securityComplianceOpsModules } from './domains/security-compliance-ops/index.js';
import { tokensAssetsModules } from './domains/tokens-assets/index.js';
import { verticalsModules } from './domains/verticals/index.js';
import { walletsPaymentsModules } from './domains/wallets-payments/index.js';
import { CORE_MODULE_HANDLERS } from './handlers/index.js';
import { resolveDependencyClosure } from './resolver.js';
import type {
  ModuleActionContext,
  ModuleActionResult,
  ModuleBackendStatus,
  ModuleBlueprintContribution,
  ModuleClosureResult,
  ModuleDomainId,
  ModuleParamValidationResult,
  ModuleSummary,
  StudioModuleDefinition,
} from './types.js';
import { validateModuleParams } from './validator.js';

export * from './types.js';
export { ALL_MODULE_DOMAINS } from './catalogue.js';
export { CORE_MODULE_HANDLERS } from './handlers/index.js';

const ALL_MODULES: readonly StudioModuleDefinition[] = [
  ...identityAccessModules,
  ...walletsPaymentsModules,
  ...tokensAssetsModules,
  ...defiFinanceModules,
  ...nftMediaModules,
  ...governanceTreasuryModules,
  ...dataLogicInteropModules,
  ...commsIntegrationsModules,
  ...securityComplianceOpsModules,
  ...verticalsModules,
];

const MODULE_MAP: ReadonlyMap<string, StudioModuleDefinition> = new Map(
  ALL_MODULES.map((m) => [m.moduleId, m]),
);

const MODULES_BY_DOMAIN: ReadonlyMap<ModuleDomainId, readonly StudioModuleDefinition[]> = new Map([
  ['identity-access', identityAccessModules],
  ['wallets-payments', walletsPaymentsModules],
  ['tokens-assets', tokensAssetsModules],
  ['defi-finance', defiFinanceModules],
  ['nft-media', nftMediaModules],
  ['governance-treasury', governanceTreasuryModules],
  ['data-logic-interop', dataLogicInteropModules],
  ['comms-integrations', commsIntegrationsModules],
  ['security-compliance-ops', securityComplianceOpsModules],
  ['verticals', verticalsModules],
]);

export function getAllModules(): readonly StudioModuleDefinition[] {
  return ALL_MODULES;
}

export function getModuleById(moduleId: string): StudioModuleDefinition | undefined {
  return MODULE_MAP.get(moduleId);
}

export function getModulesByDomain(domain: ModuleDomainId): readonly StudioModuleDefinition[] {
  return MODULES_BY_DOMAIN.get(domain) ?? [];
}

export function filterModules(filters: {
  domain?: string;
  division?: string;
  projectType?: string;
  status?: string;
  q?: string;
}): StudioModuleDefinition[] {
  const q = (filters.q ?? '').trim().toLowerCase();
  const domain = (filters.domain ?? '').trim().toLowerCase();
  const division = (filters.division ?? '').trim().toLowerCase();
  const projectType = (filters.projectType ?? '').trim().toLowerCase();
  const status = (filters.status ?? '').trim().toLowerCase();

  return ALL_MODULES.filter((m) => {
    if (domain && m.domain !== domain) return false;
    if (division && (m.division ?? '').toLowerCase() !== division) return false;
    if (projectType && m.projectType.toLowerCase() !== projectType) return false;
    if (status && m.backendStatus !== status) return false;
    if (q) {
      const hay = `${m.moduleId} ${m.title} ${m.rawCategory} ${m.blurb} ${m.tags.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function getModuleSummary(): ModuleSummary {
  const byDomain = Object.fromEntries(ALL_MODULE_DOMAINS.map((d) => [d, 0])) as Record<ModuleDomainId, number>;
  const byBackendStatus: Record<ModuleBackendStatus, number> = {
    implemented: 0,
    preset: 0,
    schema_only: 0,
  };
  const byProjectType: Record<string, number> = {};
  const byDivision: Record<string, number> = {};
  let withEntityPresets = 0;
  let withParamSchema = 0;
  let withDependencies = 0;

  for (const m of ALL_MODULES) {
    byDomain[m.domain] = (byDomain[m.domain] ?? 0) + 1;
    byBackendStatus[m.backendStatus] += 1;
    byProjectType[m.projectType] = (byProjectType[m.projectType] ?? 0) + 1;
    const divKey = m.division ?? 'unscoped';
    byDivision[divKey] = (byDivision[divKey] ?? 0) + 1;
    if (m.entityPresets.length > 0) withEntityPresets += 1;
    if (m.paramSchema) withParamSchema += 1;
    if (m.dependsOn.length > 0) withDependencies += 1;
  }

  return {
    total: ALL_MODULES.length,
    byDomain,
    byBackendStatus,
    byProjectType,
    byDivision,
    withEntityPresets,
    withParamSchema,
    withDependencies,
  };
}

export function resolveModuleClosure(requestedIds: readonly string[]): ModuleClosureResult {
  return resolveDependencyClosure(MODULE_MAP, requestedIds);
}

export function validateModuleParameters(
  moduleId: string,
  params: unknown,
): ModuleParamValidationResult {
  const mod = MODULE_MAP.get(moduleId);
  if (!mod) {
    return {
      valid: false,
      issues: [{ path: 'moduleId', message: `Unknown module "${moduleId}".` }],
    };
  }
  return validateModuleParams(mod.paramSchema, params);
}

export function buildBlueprintContribution(
  requestedIds: readonly string[],
): ModuleBlueprintContribution {
  const closure = resolveModuleClosure(requestedIds);
  const collections: ModuleBlueprintContribution['collections'] = [];
  const actions: ModuleBlueprintContribution['actions'] = [];
  const seenCollectionNames = new Set<string>();

  for (const id of closure.ordered) {
    const mod = MODULE_MAP.get(id);
    if (!mod) continue;
    for (const preset of mod.entityPresets) {
      const colName = preset.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
      if (!colName || seenCollectionNames.has(colName)) continue;
      seenCollectionNames.add(colName);
      collections.push({
        name: colName,
        sourceModuleId: mod.moduleId,
        fields: preset.fields.map((f) => ({
          name: f.name,
          type: f.type,
          ...(f.format ? { format: f.format } : {}),
          ...(f.required !== undefined ? { required: f.required } : {}),
          ...(f.unique !== undefined ? { unique: f.unique } : {}),
          ...(f.private !== undefined ? { private: f.private } : {}),
        })),
      });
    }
    for (const action of mod.supportedActions) {
      actions.push({ moduleId: mod.moduleId, action });
    }
  }

  return {
    moduleIds: closure.ordered,
    collections,
    actions,
    missingIds: closure.missingIds,
  };
}

export async function executeModuleAction(
  ctx: ModuleActionContext,
  moduleId: string,
  action: string,
  input: unknown,
): Promise<ModuleActionResult> {
  const handler = CORE_MODULE_HANDLERS.get(moduleId);
  if (!handler) {
    return {
      ok: false,
      error: {
        code: 'MODULE_ACTION_NOT_IMPLEMENTED',
        message: `Module "${moduleId}" has no stateful backend action handler.`,
        fix: 'Use the module entity presets and Blueprint compiler pipeline, or select one of the implemented core modules.',
      },
    };
  }
  const fn = handler.actions[action];
  if (!fn) {
    return {
      ok: false,
      error: {
        code: 'ACTION_NOT_FOUND',
        message: `Action "${action}" is not supported by module "${moduleId}".`,
        fix: `Supported actions: ${Object.keys(handler.actions).join(', ')}.`,
      },
    };
  }
  return fn(ctx, input);
}
