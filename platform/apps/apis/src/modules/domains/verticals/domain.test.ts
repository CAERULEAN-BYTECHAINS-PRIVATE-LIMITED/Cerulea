import { describe, expect, it } from 'vitest';
import { verticalsModules } from './index.js';

describe('verticals domain modules', () => {
  it('contains distinct, well-formed industry and public-sector vertical modules', () => {
    const ids = new Set(verticalsModules.map((m) => m.moduleId));
    expect(verticalsModules.length).toBeGreaterThan(0);
    expect(ids.size).toBe(verticalsModules.length);
    expect(verticalsModules.every((m) => m.domain === 'verticals')).toBe(true);
    expect(verticalsModules.some((m) => m.division === 'govt')).toBe(true);
  });
});
