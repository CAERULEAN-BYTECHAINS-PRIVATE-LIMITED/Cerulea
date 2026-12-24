import {
  loadEntityPresetsMap,
  loadRawSeedModules,
  resolveModuleDomain,
} from './catalogue.js';
import { CORE_MODULE_HANDLERS } from './handlers/index.js';
import type { ModuleDomainId, StudioModuleDefinition } from './types.js';

export function buildDomainModules(domain: ModuleDomainId): StudioModuleDefinition[] {
  const raw = loadRawSeedModules();
  const presetsMap = loadEntityPresetsMap();

  return raw
    .filter((entry) => resolveModuleDomain(entry.category) === domain)
    .map((entry) => {
      const entityPresets = presetsMap[entry.moduleId] ?? [];
      const handler = CORE_MODULE_HANDLERS.get(entry.moduleId);
      const backendStatus = handler
        ? 'implemented'
        : entityPresets.length > 0
          ? 'preset'
          : 'schema_only';

      return {
        moduleId: entry.moduleId,
        title: entry.title,
        projectType: entry.projectType,
        rawCategory: entry.category,
        domain,
        division: entry.division ?? null,
        tags: Array.isArray(entry.tags) ? entry.tags : [],
        blurb: entry.blurb ?? '',
        longDescription: entry.longDescription ?? '',
        dependsOn: Array.isArray(entry.dependsOn) ? entry.dependsOn : [],
        recommends: Array.isArray(entry.recommends) ? entry.recommends : [],
        reasonByDepId: entry.reasonByDepId ?? {},
        paramSchema: entry.configSchema ?? null,
        entityPresets,
        backendStatus,
        supportedActions: handler ? Object.keys(handler.actions) : [],
      };
    });
}
