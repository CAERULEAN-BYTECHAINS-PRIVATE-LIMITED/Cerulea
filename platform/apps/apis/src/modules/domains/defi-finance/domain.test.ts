import { describe, expect, it } from 'vitest';
import { defiFinanceModules } from './index.js';

describe('defi-finance domain modules', () => {
  it('contains distinct, well-formed DeFi modules', () => {
    const ids = new Set(defiFinanceModules.map((m) => m.moduleId));
    expect(defiFinanceModules.length).toBeGreaterThan(0);
    expect(ids.size).toBe(defiFinanceModules.length);
    expect(defiFinanceModules.every((m) => m.domain === 'defi-finance')).toBe(true);
  });
});
