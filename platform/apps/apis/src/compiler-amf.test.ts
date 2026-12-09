import { describe, it, expect } from 'vitest';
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
});
