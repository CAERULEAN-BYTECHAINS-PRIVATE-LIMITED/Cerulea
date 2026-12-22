import { describe, expect, it } from 'vitest';
import {
  OUTCOME_CATALOGUE,
  detectConflictsAndCycles,
  resolveDependencyClosure,
  type ModuleLike,
} from '@/lib/blueprint-canvas-engine';

describe('BLP-023 / STU-044..045: Blueprint canvas engine', () => {
  const lib = new Map<string, ModuleLike>([
    ['core-state', { moduleId: 'core-state', title: 'Core State' }],
    ['audit-logs', { moduleId: 'audit-logs', title: 'Audit Logs', dependsOn: ['core-state'] }],
    ['registry-core', { moduleId: 'registry-core', title: 'Registry Core', dependsOn: ['audit-logs'] }],
    ['workflow-engine', { moduleId: 'workflow-engine', title: 'Workflow Engine', dependsOn: ['registry-core'] }],
  ]);

  it('resolves full transitive dependency closure in topological order', () => {
    const closure = resolveDependencyClosure(['workflow-engine'], lib);
    expect(closure).toEqual(['core-state', 'audit-logs', 'registry-core', 'workflow-engine']);
  });

  it('reports missing dependencies with a one-action fix', () => {
    const conflicts = detectConflictsAndCycles(['registry-core'], lib, []);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].kind).toBe('missing-dependency');
    expect(conflicts[0].fixModuleId).toBe('audit-logs');
    expect(conflicts[0].fixLabel).toContain('Install');
  });

  it('detects cycles in module links and names the edge to remove', () => {
    const conflicts = detectConflictsAndCycles(
      ['core-state', 'audit-logs'],
      lib,
      [
        { id: 'e1', source: 'n_core-state', target: 'n_audit-logs' },
        { id: 'e2', source: 'n_audit-logs', target: 'n_core-state' },
      ],
    );
    const cycle = conflicts.find((c) => c.kind === 'cycle');
    expect(cycle).toBeDefined();
    expect(cycle!.removeEdgeIds && cycle!.removeEdgeIds.length > 0).toBe(true);
  });

  it('includes outcomes for all six bridge targets', () => {
    const bridges = OUTCOME_CATALOGUE.filter((o) => o.area === 'Bridges');
    expect(bridges).toHaveLength(6);
    expect(bridges.map((b) => b.id).sort()).toEqual([
      'out-bridge-avalanche',
      'out-bridge-bitcoin',
      'out-bridge-cosmos',
      'out-bridge-evm',
      'out-bridge-polkadot',
      'out-bridge-solana',
    ]);
  });
});
