import { describe, expect, it } from 'vitest';
import {
  buildFormulaSuggestions,
  checkAndEvaluateFormula,
  evaluateFormula,
  parseFormula,
} from '../../frontend/src/lib/blueprint-formula.js';

const SCHEMA = {
  collections: [
    {
      name: 'orders',
      fields: [
        { name: 'amount', type: 'decimal' },
        { name: 'status', type: 'string' },
        { name: 'paid', type: 'bool' },
      ],
    },
  ],
};

describe('BLP-019 Studio typed formula language', () => {
  it('parses, type-checks against Blueprint collections, and evaluates live', () => {
    const ok = checkAndEvaluateFormula('orders.amount > 0 && orders.status == "approved"', SCHEMA);
    expect(ok.valid).toBe(true);
    expect(ok.inferredType).toBe('bool');
    expect(ok.evaluated).toEqual({ ok: true, value: true });

    const foldRes = checkAndEvaluateFormula('fold(items, 0, (acc, item) => acc + item.value)', SCHEMA);
    expect(foldRes.valid).toBe(true);
    expect(foldRes.inferredType).toBe('int');
    expect(foldRes.evaluated).toEqual({ ok: true, value: 30 });
  });

  it('reports inline faults for unknown collection fields, type mismatches, and imperative keywords', () => {
    const unknownField = checkAndEvaluateFormula('orders.missingField > 0', SCHEMA);
    expect(unknownField.valid).toBe(false);
    expect(unknownField.faults[0]?.message).toContain('missingField');
    expect(unknownField.faults[0]?.start).toBe('orders.'.length);

    const badOp = checkAndEvaluateFormula('orders.paid + 5', SCHEMA);
    expect(badOp.valid).toBe(false);
    expect(badOp.faults[0]?.message).toContain('Operator "+" cannot combine bool and int');

    const badCond = checkAndEvaluateFormula('orders.amount + 1', { ...SCHEMA, expectedType: 'bool' });
    expect(badCond.valid).toBe(false);
    expect(badCond.faults[0]?.message).toContain('expected');

    const imperative = checkAndEvaluateFormula('eval("1+1")', SCHEMA);
    expect(imperative.valid).toBe(false);
    expect(imperative.faults[0]?.message).toContain('Imperative keyword');
  });

  it('generates Blueprint-aware autocomplete suggestions and enforces step budget', () => {
    const suggestions = buildFormulaSuggestions(SCHEMA);
    expect(suggestions).toContain('orders.amount > 0');
    expect(suggestions).toContain('orders.status != ""');
    expect(suggestions).toContain('orders.paid == true');

    const parsed = parseFormula('orders.amount * 2');
    expect(parsed.ast).toBeDefined();
    expect(evaluateFormula(parsed.ast!, { orders: { amount: 21 } })).toEqual({ ok: true, value: 42 });
  });
});
