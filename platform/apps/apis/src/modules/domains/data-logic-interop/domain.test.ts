import { describe, expect, it } from 'vitest';
import { dataLogicInteropModules } from './index.js';

describe('data-logic-interop domain modules', () => {
  it('contains distinct, well-formed data, logic, protocol, and interop modules', () => {
    const ids = new Set(dataLogicInteropModules.map((m) => m.moduleId));
    expect(dataLogicInteropModules.length).toBeGreaterThan(0);
    expect(ids.size).toBe(dataLogicInteropModules.length);
    expect(dataLogicInteropModules.every((m) => m.domain === 'data-logic-interop')).toBe(true);
  });
});
