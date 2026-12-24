import { describe, expect, it } from 'vitest';
import { governanceTreasuryModules } from './index.js';

describe('governance-treasury domain modules', () => {
  it('contains distinct, well-formed modules including voting, proposals, and treasury', () => {
    const ids = new Set(governanceTreasuryModules.map((m) => m.moduleId));
    expect(governanceTreasuryModules.length).toBeGreaterThan(0);
    expect(ids.size).toBe(governanceTreasuryModules.length);
    for (const req of ['voting', 'proposals', 'treasury']) {
      expect(ids.has(req)).toBe(true);
    }
    expect(governanceTreasuryModules.every((m) => m.domain === 'governance-treasury')).toBe(true);
  });
});
