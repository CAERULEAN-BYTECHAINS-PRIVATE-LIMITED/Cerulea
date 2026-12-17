import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { compileBlueprint } from './services/compiler.js';

describe('Access Manifest compiler derivation (AMF-002, AMF-003)', () => {
  it('infers exact, prefix, and full spans from action effects and expressions', () => {
    const res = compileBlueprint({
      collections: [{ name: 'orders' }, { name: 'audit_log' }],
      actions: [
        {
          name: 'settle_order',
          params: [{ name: 'orderId', type: 'uuid' }],
          transactionClass: 'financial',
          effects: [
            { kind: 'read', collection: 'orders', keyExpr: 'param:orderId' },
            { kind: 'prefix_scan', collection: 'orders', prefix: 'pending:' },
            { kind: 'insert', collection: 'audit_log', keyExpr: 'param:orderId' },
          ],
        },
        {
          name: 'export_all_orders',
          transactionClass: 'routine',
          effects: [{ kind: 'scan', collection: 'orders', keyExpr: '*' }],
        },
      ],
    });

    expect(res.ok).toBe(true);
    const settle = res.accessManifests.find((m) => m.action === 'settle_order');
    expect(settle).toBeDefined();
    expect(settle?.reads).toEqual([{ collection: 'orders', span: 'prefix' }]);
    expect(settle?.writes).toEqual([{ collection: 'audit_log', span: 'exact' }]);
    expect(settle?.transactionClass).toBe('financial');

    const exportAll = res.accessManifests.find((m) => m.action === 'export_all_orders');
    expect(exportAll).toBeDefined();
    expect(exportAll?.reads).toEqual([{ collection: 'orders', span: 'full' }]);
  });

  it('reports AMF_DERIVATION_FAULT with exact Blueprint path on undeclared param or unknown collection', () => {
    const res = compileBlueprint({
      collections: [{ name: 'orders' }],
      actions: [
        {
          name: 'bad_action',
          params: [{ name: 'orderId', type: 'uuid' }],
          effects: [
            { kind: 'write', collection: 'missing_col', keyExpr: 'param:unknownParam' },
          ],
        },
      ],
    });

    expect(res.ok).toBe(false);
    const faults = res.diagnostics.filter((d) => d.code === 'AMF_DERIVATION_FAULT');
    expect(faults.length).toBeGreaterThanOrEqual(2);
    expect(faults.some((f) => f.path === 'actions[0].effects[0].collection')).toBe(true);
    expect(faults.some((f) => f.path === 'actions[0].effects[0].keyExpr')).toBe(true);
  });

  it('catches undeclared param when params is omitted, unknown collections in reads/writes, and compensation faults', () => {
    const res = compileBlueprint({
      collections: [{ name: 'orders' }],
      actions: [
        {
          name: 'faulty_action',
          reads: [{ collection: 'ghost_reads', keyExpr: 'param:missingId' }],
          writes: [{ collection: 'ghost_writes' }],
          effects: [{ kind: 'prefix_scan', collection: 'orders', prefix: '' }],
          compensation: [{ kind: 'delete', collection: 'ghost_comp', keySelector: 'param:compId' }],
        },
      ],
    });

    expect(res.ok).toBe(false);
    const faults = res.diagnostics.filter((d) => d.code === 'AMF_DERIVATION_FAULT');
    expect(faults.some((f) => f.path === 'actions[0].reads[0].collection')).toBe(true);
    expect(faults.some((f) => f.path === 'actions[0].reads[0].keyExpr')).toBe(true);
    expect(faults.some((f) => f.path === 'actions[0].writes[0].collection')).toBe(true);
    expect(faults.some((f) => f.path === 'actions[0].effects[0].prefix')).toBe(true);
    expect(faults.some((f) => f.path === 'actions[0].compensation[0].collection')).toBe(true);
    expect(faults.some((f) => f.path === 'actions[0].compensation[0].keySelector')).toBe(true);
  });

  it('merges effects and compensation using canonical span lattice (exact < prefix < full)', () => {
    const res = compileBlueprint({
      collections: [{ name: 'parcel' }, { name: 'transfer' }],
      actions: [
        {
          name: 'transfer_parcel',
          params: [{ name: 'survey_number', type: 'text' }, { name: 'district', type: 'text' }],
          transactionClass: 'structural',
          effects: [
            { kind: 'read', collection: 'parcel', keySelector: 'param:survey_number' },
            { kind: 'insert', collection: 'transfer', keySelector: 'param:survey_number' },
          ],
          compensation: [
            { kind: 'prefix_scan', collection: 'parcel', prefix: 'param:district' },
          ],
        },
      ],
    });

    expect(res.ok).toBe(true);
    const manifest = res.accessManifests[0];
    expect(manifest.action).toBe('transfer_parcel');
    expect(manifest.transactionClass).toBe('structural');
    expect(manifest.reads).toEqual([{ collection: 'parcel', span: 'prefix' }]);
    expect(manifest.writes).toEqual([{ collection: 'transfer', span: 'exact' }]);

    // AMF-008: Deployment Manifest Actions group carries reads, writes, and class for every action.
    expect(res.deploymentManifest.groups.actions).toEqual([manifest]);
    expect(res.deploymentManifest.summary.actions).toBe(1);
  });

  it('matches shared Rust/TS golden vectors in cerulea-blueprint/tests/amf_golden_vectors.json (AMF-001..003)', () => {
    const goldenPath = path.resolve(
      process.cwd(),
      '../../../cerulea-blueprint/tests/amf_golden_vectors.json',
    );
    const golden = JSON.parse(fs.readFileSync(goldenPath, 'utf8')) as {
      collections: unknown[];
      composedBlocks: unknown[];
      actions: unknown[];
      expected: unknown[];
    };
    const res = compileBlueprint({
      collections: golden.collections,
      composedBlocks: golden.composedBlocks,
      actions: golden.actions,
    });
    expect(res.ok).toBe(true);
    expect(res.accessManifests).toEqual(golden.expected);
  });

  it('validates structured KeySelector objects, prefix(param:...) expressions, and unknown effect kinds (AMF-003)', () => {
    const res = compileBlueprint({
      collections: [{ name: 'orders' }],
      actions: [
        {
          name: 'bad_selectors',
          params: [{ name: 'orderId', type: 'text' }],
          effects: [
            { kind: 'read', collection: 'orders', keySelector: 'prefix(param:missingPrefix)' },
            { kind: 'read', collection: 'orders', keySelector: { kind: 'InvalidSpan', expr: 'param:orderId' } },
            { kind: 'explode', collection: 'orders', keySelector: 'param:orderId' },
          ],
        },
      ],
    });

    expect(res.ok).toBe(false);
    const faults = res.diagnostics.filter((d) => d.code === 'AMF_DERIVATION_FAULT');
    expect(faults.some((f) => f.path === 'actions[0].effects[0].keySelector')).toBe(true);
    expect(faults.some((f) => f.path === 'actions[0].effects[1].keySelector.kind')).toBe(true);
    expect(faults.some((f) => f.path === 'actions[0].effects[2].kind')).toBe(true);
  });

  it('substitutes run_block arguments and reports nested block faults at composedBlocks[i].effects[j]', () => {
    const res = compileBlueprint({
      collections: [{ name: 'orders' }],
      composedBlocks: [
        {
          id: 'write_with_arg',
          params: [{ name: 'targetKey' }],
          effects: [
            { kind: 'insert', collection: 'orders', keySelector: 'param:targetKey' },
            { kind: 'read', collection: 'missing_nested', keySelector: 'param:undeclaredNested' },
          ],
        },
      ],
      actions: [
        {
          name: 'caller_action',
          params: [{ name: 'orderId' }],
          effects: [
            { kind: 'run_block', block: 'write_with_arg', arguments: { targetKey: 'param:orderId' } },
          ],
        },
      ],
    });

    expect(res.ok).toBe(false);
    const faults = res.diagnostics.filter((d) => d.code === 'AMF_DERIVATION_FAULT');
    expect(faults.some((f) => f.path === 'composedBlocks[0].effects[1].collection')).toBe(true);
    expect(faults.some((f) => f.path === 'composedBlocks[0].effects[1].keySelector')).toBe(true);
  });

  it('keeps blueprintHash untouched while resolving project and per-module substrates (BLP-031)', () => {
    const bp = {
      collections: [{ name: 'orders' }],
      modules: [
        { id: 'mod_core', name: 'Core' },
        { id: 'mod_bridge', name: 'Bridge' },
      ],
      actions: [
        {
          name: 'place_order',
          params: [{ name: 'orderId', type: 'text' }],
          effects: [{ kind: 'insert', collection: 'orders', keySelector: 'param:orderId' }],
        },
      ],
    };

    const nativeRes = compileBlueprint(bp, { target: 'native' });
    const wasmRes = compileBlueprint(bp, { target: 'wasm' });
    const mixedRes = compileBlueprint(bp, {
      target: 'evm',
      modules: { mod_core: 'wasm' },
    });

    expect(nativeRes.ok).toBe(true);
    expect(wasmRes.blueprintHash).toBe(nativeRes.blueprintHash);
    expect(mixedRes.blueprintHash).toBe(nativeRes.blueprintHash);
    expect(mixedRes.deploymentManifest.groups.chain.substrate).toBe('evm');
    expect(mixedRes.deploymentManifest.groups.modules).toEqual([
      { id: 'mod_core', name: 'Core', substrate: 'wasm' },
      { id: 'mod_bridge', name: 'Bridge', substrate: 'evm' },
    ]);
  });

  it('blocks unbounded loops, privilege escalation paths, and unguarded state writes (API-035)', () => {
    const res = compileBlueprint({
      identities: [{ name: 'registrar' }],
      collections: [{ name: 'roles' }, { name: 'orders' }],
      actions: [
        {
          name: 'escalate_self',
          transactionClass: 'routine',
          permittedRoles: ['public'],
          effects: [{ kind: 'insert', collection: 'roles', keySelector: '*' }],
        },
        {
          name: 'unguarded_insert',
          transactionClass: 'routine',
          effects: [{ kind: 'insert', collection: 'orders', keySelector: '*' }],
        },
        {
          name: 'infinite_loop',
          unboundedLoop: true,
          permittedRoles: ['registrar'],
          effects: [],
        },
      ],
    });

    expect(res.ok).toBe(false);
    expect(res.diagnostics.some((d) => d.code === 'PRIVILEGE_ESCALATION_BLOCKED' && d.path === 'actions[0]')).toBe(true);
    expect(res.diagnostics.some((d) => d.code === 'UNGUARDED_STATE_WRITE_BLOCKED' && d.path === 'actions[1]')).toBe(true);
    expect(res.diagnostics.some((d) => d.code === 'UNBOUNDED_LOOP_BLOCKED' && d.path === 'actions[2]')).toBe(true);
  });
});
