// blueprint-canvas-engine.ts
// Package-manager dependency closure, conflict/cycle detection, outcomes catalogue,
// bridge outcomes, and valid Feeds/Triggers pair resolution (STU-044 - STU-049, STU-056).

export interface OutcomeEntry {
  id: string;
  area: string;
  statement: string;
  modules: string[];
  bridgeTarget?: string;
}

export const OUTCOME_CATALOGUE: OutcomeEntry[] = [
  {
    id: 'out-record-registry',
    area: 'Records & Audit',
    statement: 'Keep an immutable registry of records with inclusion proofs and audit logs',
    modules: ['audit-logs', 'registry-core'],
  },
  {
    id: 'out-role-access',
    area: 'Identity & Access',
    statement: 'Restrict record reads and writes by organisational role and identity',
    modules: ['rbac-permissions', 'identity-registry'],
  },
  {
    id: 'out-workflow-approvals',
    area: 'Workflows',
    statement: 'Route records through multi-step approvals with timers and deadlines',
    modules: ['workflow-engine', 'notifications'],
  },
  {
    id: 'out-fiat-billing',
    area: 'Economics',
    statement: 'Charge fiat subscriptions or per-use fees with invoices and receipts',
    modules: ['fiat-billing', 'notifications'],
  },
  {
    id: 'out-oracle-feeds',
    area: 'Data & Oracles',
    statement: 'Ingest external attested data feeds into Blueprint rules',
    modules: ['oracles', 'audit-logs'],
  },
  {
    id: 'out-document-storage',
    area: 'Storage',
    statement: 'Store large files off-chain with content commitments on-chain',
    modules: ['ipfs', 'audit-logs'],
  },
  // STU-056: One outcome per bridge target network
  {
    id: 'out-bridge-evm',
    area: 'Bridges',
    statement: 'Bridge verified proofs and messages with Ethereum and EVM rollups',
    modules: ['bridge-evm'],
    bridgeTarget: 'Ethereum & EVM Rollups',
  },
  {
    id: 'out-bridge-cosmos',
    area: 'Bridges',
    statement: 'Bridge verified proofs and messages with Cosmos IBC networks',
    modules: ['bridge-cosmos'],
    bridgeTarget: 'Cosmos',
  },
  {
    id: 'out-bridge-solana',
    area: 'Bridges',
    statement: 'Bridge verified proofs and messages with Solana',
    modules: ['bridge-solana'],
    bridgeTarget: 'Solana',
  },
  {
    id: 'out-bridge-polkadot',
    area: 'Bridges',
    statement: 'Bridge verified proofs and messages with Polkadot',
    modules: ['bridge-polkadot'],
    bridgeTarget: 'Polkadot',
  },
  {
    id: 'out-bridge-avalanche',
    area: 'Bridges',
    statement: 'Bridge verified proofs and messages with Avalanche',
    modules: ['bridge-avalanche'],
    bridgeTarget: 'Avalanche',
  },
  {
    id: 'out-bridge-bitcoin',
    area: 'Bridges',
    statement: 'Anchor and verify state proofs with Bitcoin',
    modules: ['bridge-bitcoin'],
    bridgeTarget: 'Bitcoin',
  },
];

export interface ModuleLike {
  moduleId: string;
  title: string;
  dependsOn?: string[];
  recommends?: string[];
  blurb?: string;
  reasonByDepId?: Record<string, string>;
}

export interface ConflictReportItem {
  id: string;
  kind: 'missing-dependency' | 'cycle' | 'duplicate-role';
  message: string;
  fixLabel?: string;
  fixModuleId?: string;
  removeEdgeIds?: string[];
}

export function resolveDependencyClosure(
  seedModuleIds: string[],
  libById: Map<string, ModuleLike>,
): string[] {
  const ordered: string[] = [];
  const visited = new Set<string>();

  function visit(modId: string) {
    if (visited.has(modId)) return;
    visited.add(modId);
    const mod = libById.get(modId);
    if (mod?.dependsOn) {
      for (const dep of mod.dependsOn) {
        if (libById.has(dep)) visit(dep);
      }
    }
    ordered.push(modId);
  }

  for (const id of seedModuleIds) {
    visit(id);
  }
  return ordered;
}

export function detectConflictsAndCycles(
  installedIds: string[],
  libById: Map<string, ModuleLike>,
  edges: Array<{ id: string; source: string; target: string }>,
): ConflictReportItem[] {
  const items: ConflictReportItem[] = [];
  const installedSet = new Set(installedIds);

  // 1. Missing required dependencies
  for (const id of installedIds) {
    const mod = libById.get(id);
    for (const dep of mod?.dependsOn ?? []) {
      if (!installedSet.has(dep) && libById.has(dep)) {
        const depTitle = libById.get(dep)?.title || dep;
        items.push({
          id: `missing:${id}->${dep}`,
          kind: 'missing-dependency',
          message: `"${mod?.title || id}" requires "${depTitle}", which is not installed on the canvas.`,
          fixLabel: `Install ${depTitle}`,
          fixModuleId: dep,
        });
      }
    }
  }

  // 2. Cycle detection on directed edges
  const adj = new Map<string, Array<{ to: string; edgeId: string }>>();
  for (const e of edges) {
    const list = adj.get(e.source) ?? [];
    list.push({ to: e.target, edgeId: e.id });
    adj.set(e.source, list);
  }

  const state = new Map<string, 0 | 1 | 2>();
  for (const start of installedIds.map((id) => `n_${id}`)) {
    if ((state.get(start) ?? 0) !== 0) continue;
    const dfs = (u: string) => {
      state.set(u, 1);
      for (const { to, edgeId } of adj.get(u) ?? []) {
        const st = state.get(to) ?? 0;
        if (st === 1) {
          items.push({
            id: `cycle:${edgeId}`,
            kind: 'cycle',
            message: `Circular link detected between "${u.replace(/^n_/, '')}" and "${to.replace(/^n_/, '')}".`,
            fixLabel: 'Remove cyclic link',
            removeEdgeIds: [edgeId],
          });
        } else if (st === 0) {
          dfs(to);
        }
      }
      state.set(u, 2);
    };
    dfs(start);
  }

  return items;
}

export function getDependantsOf(
  moduleId: string,
  installedIds: string[],
  libById: Map<string, ModuleLike>,
): string[] {
  return installedIds
    .filter((id) => id !== moduleId)
    .filter((id) => (libById.get(id)?.dependsOn ?? []).includes(moduleId))
    .map((id) => libById.get(id)?.title || id);
}

export function getValidConnectionPairs(
  sourceMod?: ModuleLike | null,
  targetMod?: ModuleLike | null,
): Array<{ rel: 'feeds' | 'triggers'; label: string; description: string }> {
  const sName = sourceMod?.title || 'Source module';
  const tName = targetMod?.title || 'Target module';
  return [
    {
      rel: 'feeds',
      label: 'Feeds',
      description: `${sName} passes validated records or state to ${tName}.`,
    },
    {
      rel: 'triggers',
      label: 'Triggers',
      description: `${sName} initiates an action or workflow step in ${tName}.`,
    },
  ];
}
