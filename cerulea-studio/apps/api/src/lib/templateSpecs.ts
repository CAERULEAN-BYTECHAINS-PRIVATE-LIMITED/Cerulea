import fs from 'node:fs';
import path from 'node:path';

export interface TemplateRoleSpec {
  id: string;
  title: string;
  responsibilities: string[];
  permissions: string[];
  collections: string[];
}

export interface TemplateFlowStep {
  step: number;
  actor: string;
  action: string;
  emittedEvent: string;
}

export interface TemplateFlowSpec {
  id: string;
  title: string;
  trigger: string;
  actors: string[];
  steps: TemplateFlowStep[];
}

export interface TemplateScreenSpec {
  id: string;
  title: string;
  route: string;
  screenType: string;
  primaryCollection: string;
  fields: string[];
  components: string[];
  allowedRoles: string[];
}

export interface TemplateSpec {
  templateId: string;
  title: string;
  description: string;
  projectType: 'dapp' | 'blockchain';
  sector: 'dapp' | 'enterprise' | 'govt' | 'shared';
  modules: string[];
  roles: TemplateRoleSpec[];
  flows: TemplateFlowSpec[];
  sectorVariants: Record<string, unknown>;
  screens: TemplateScreenSpec[];
  nfrs: Record<string, unknown>;
  acceptanceCriteria: string[];
}

let _cache: Record<string, TemplateSpec> | null = null;

function resolveSpecsPath(): string {
  const candidates = [
    path.resolve(process.cwd(), '../frontend/src/data/template-specs.json'),
    path.resolve(process.cwd(), 'cerulea-studio/apps/frontend/src/data/template-specs.json'),
    path.resolve(__dirname, '../../../frontend/src/data/template-specs.json'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Could not locate template-specs.json');
}

function loadSpecs(): Record<string, TemplateSpec> {
  if (_cache) return _cache;
  const raw = JSON.parse(fs.readFileSync(resolveSpecsPath(), 'utf8'));
  _cache = raw.specs ?? raw;
  return _cache!;
}

export function getTemplateSpecById(templateId: string): TemplateSpec | undefined {
  return loadSpecs()[templateId];
}

export function getTemplateSpecsSummary() {
  const all = Object.values(loadSpecs());
  const bySector: Record<string, number> = {};
  let totalRoles = 0;
  let totalFlows = 0;
  let totalScreens = 0;
  let totalCriteria = 0;
  let sharedWithSectorDiffs = 0;

  for (const s of all) {
    bySector[s.sector] = (bySector[s.sector] ?? 0) + 1;
    totalRoles += s.roles.length;
    totalFlows += s.flows.length;
    totalScreens += s.screens.length;
    totalCriteria += s.acceptanceCriteria.length;
    if (s.sector === 'shared' && s.sectorVariants.enterprise && s.sectorVariants.govt) {
      sharedWithSectorDiffs++;
    }
  }

  return {
    total: all.length,
    bySector,
    sharedWithSectorDiffs,
    totalRoles,
    totalFlows,
    totalScreens,
    totalCriteria,
  };
}
