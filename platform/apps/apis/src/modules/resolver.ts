import type { ModuleClosureResult, StudioModuleDefinition } from './types.js';

export function resolveDependencyClosure(
  moduleMap: ReadonlyMap<string, StudioModuleDefinition>,
  requestedIds: readonly string[],
): ModuleClosureResult {
  const requested = Array.from(new Set(requestedIds.filter((id) => typeof id === 'string' && id.trim())));
  const requestedSet = new Set(requested);
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const stack: string[] = [];
  const ordered: string[] = [];
  const missingIds = new Set<string>();
  const cycles: string[][] = [];

  function visit(id: string): void {
    if (visited.has(id)) return;
    if (visiting.has(id)) {
      const start = stack.indexOf(id);
      if (start >= 0) {
        cycles.push([...stack.slice(start), id]);
      }
      return;
    }

    const mod = moduleMap.get(id);
    if (!mod) {
      missingIds.add(id);
      return;
    }

    visiting.add(id);
    stack.push(id);
    for (const depId of mod.dependsOn) {
      visit(depId);
    }
    stack.pop();
    visiting.delete(id);
    visited.add(id);
    ordered.push(id);
  }

  for (const id of requested) {
    visit(id);
  }

  const addedDependencies = ordered.filter((id) => !requestedSet.has(id));
  return {
    requested,
    ordered,
    addedDependencies,
    missingIds: Array.from(missingIds),
    cycles,
  };
}
