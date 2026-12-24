import { describe, expect, it } from 'vitest';
import { walletsPaymentsModules } from './index.js';

describe('wallets-payments domain modules', () => {
  it('contains distinct, well-formed modules including gasless-relayer', () => {
    const ids = new Set(walletsPaymentsModules.map((m) => m.moduleId));
    expect(walletsPaymentsModules.length).toBeGreaterThan(0);
    expect(ids.size).toBe(walletsPaymentsModules.length);
    expect(ids.has('gasless-relayer')).toBe(true);
    expect(walletsPaymentsModules.every((m) => m.domain === 'wallets-payments')).toBe(true);
  });
});
