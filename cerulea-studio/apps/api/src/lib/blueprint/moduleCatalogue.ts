import fs from 'node:fs';
import path from 'node:path';

export type RustCrateName =
  | 'cerulea-dapp-modules'
  | 'cerulea-enterprise-modules'
  | 'cerulea-government-modules';

export interface CatalogueModule {
  moduleId: string;
  title: string;
  projectType: string;
  division: 'dapp' | 'enterprise' | 'govt' | 'blockchain';
  rustCrate: RustCrateName;
  category: string;
  tags: string[];
  blurb: string;
  dependsOn: string[];
  recommends: string[];
  entityPresets: string[];
  hasParamSchema: boolean;
}

export interface ClosureResult {
  ordered: string[];
  missingIds: string[];
  cycles: string[][];
}

const GOVT_SHARED_IDS = new Set([
  'chain-params-governance',
  'provenance-notary',
  'did-vc-ledger',
  'civil-registry',
  'land-title-registry',
  'spectrum-registry',
  'number-registry',
  'procurement-ledger',
  'compliance-attestations',
  'evidence-chain',
]);

let _cache: Map<string, CatalogueModule> | null = null;

function resolveDataFile(fileName: string): string {
  const candidates = [
    path.resolve(process.cwd(), '../frontend/src/data', fileName),
    path.resolve(process.cwd(), 'cerulea-studio/apps/frontend/src/data', fileName),
    path.resolve(__dirname, '../../../frontend/src/data', fileName),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(`Could not locate catalogue data file: ${fileName}`);
}

function mapRustCrate(entry: Record<string, unknown>, id: string): RustCrateName {
  if (entry.division === 'govt' || GOVT_SHARED_IDS.has(id)) {
    return 'cerulea-government-modules';
  }
  if (entry.division === 'enterprise' || entry.projectType !== 'dapp') {
    return 'cerulea-enterprise-modules';
  }
  return 'cerulea-dapp-modules';
}

function loadCatalogue(): Map<string, CatalogueModule> {
  if (_cache) return _cache;

  const modsRaw = JSON.parse(fs.readFileSync(resolveDataFile('modules.seed.json'), 'utf8'));
  const list: Record<string, unknown>[] = Array.isArray(modsRaw)
    ? modsRaw
    : modsRaw.modules ?? Object.values(modsRaw).find(Array.isArray) ?? [];

  const presetsRaw: Record<string, unknown> = JSON.parse(
    fs.readFileSync(resolveDataFile('module-entity-presets.json'), 'utf8')
  );

  const map = new Map<string, CatalogueModule>();
  for (const entry of list) {
    const id = String(entry.moduleId ?? entry.id ?? '').trim();
    if (!id || map.has(id)) continue;

    const rawPreset = presetsRaw[id];
    const presetArr = Array.isArray(rawPreset)
      ? rawPreset
      : (rawPreset as { entities?: unknown[]; collections?: unknown[] } | undefined)?.entities ??
        (rawPreset as { entities?: unknown[]; collections?: unknown[] } | undefined)?.collections ??
        [];
    const entityPresets = presetArr
      .map((item) => {
        if (typeof item === 'string') return item;
        const obj = item as Record<string, unknown>;
        return String(obj.name ?? obj.label ?? obj.entity ?? obj.id ?? '');
      })
      .filter(Boolean);

    const division: CatalogueModule['division'] =
      entry.division === 'enterprise'
        ? 'enterprise'
        : entry.division === 'govt'
          ? 'govt'
          : entry.projectType === 'dapp'
            ? 'dapp'
            : 'blockchain';

    map.set(id, {
      moduleId: id,
      title: String(entry.title ?? id),
      projectType: String(entry.projectType ?? 'dapp'),
      division,
      rustCrate: mapRustCrate(entry, id),
      category: String(entry.category ?? 'general'),
      tags: Array.isArray(entry.tags) ? entry.tags.map(String) : [],
      blurb: String(entry.blurb ?? ''),
      dependsOn: Array.isArray(entry.dependsOn) ? entry.dependsOn.map(String) : [],
      recommends: Array.isArray(entry.recommends) ? entry.recommends.map(String) : [],
      entityPresets,
      hasParamSchema: Boolean(entry.configSchema),
    });
  }

  _cache = map;
  return map;
}

export function getAllModules(): CatalogueModule[] {
  return [...loadCatalogue().values()];
}

export function getModuleById(moduleId: string): CatalogueModule | undefined {
  return loadCatalogue().get(moduleId);
}

export function getModuleSummary() {
  const all = getAllModules();
  const byCrate: Record<RustCrateName, number> = {
    'cerulea-dapp-modules': 0,
    'cerulea-enterprise-modules': 0,
    'cerulea-government-modules': 0,
  };
  const byDivision: Record<string, number> = {};
  const byCategory: Record<string, number> = {};

  for (const m of all) {
    byCrate[m.rustCrate] += 1;
    byDivision[m.division] = (byDivision[m.division] ?? 0) + 1;
    byCategory[m.category] = (byCategory[m.category] ?? 0) + 1;
  }

  return { total: all.length, byCrate, byDivision, categoryCount: Object.keys(byCategory).length };
}

export function resolveDependencyClosure(requestedIds: string[]): ClosureResult {
  const map = loadCatalogue();
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const stack: string[] = [];
  const ordered: string[] = [];
  const missing = new Set<string>();
  const cycles: string[][] = [];

  function visit(id: string): void {
    if (visited.has(id)) return;
    if (visiting.has(id)) {
      const idx = stack.indexOf(id);
      if (idx >= 0) cycles.push([...stack.slice(idx), id]);
      return;
    }
    const mod = map.get(id);
    if (!mod) {
      missing.add(id);
      return;
    }
    visiting.add(id);
    stack.push(id);
    for (const dep of mod.dependsOn) {
      visit(dep);
    }
    stack.pop();
    visiting.delete(id);
    visited.add(id);
    ordered.push(id);
  }

  for (const id of requestedIds) {
    visit(id);
  }

  return {
    ordered,
    missingIds: [...missing].sort(),
    cycles,
  };
}
