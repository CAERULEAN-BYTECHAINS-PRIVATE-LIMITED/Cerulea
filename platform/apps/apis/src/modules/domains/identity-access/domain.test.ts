import { describe, expect, it } from 'vitest';
import { identityAccessModules } from './index.js';

describe('identity-access domain modules', () => {
  it('contains distinct, well-formed modules including wallet-auth, session-keys, profiles, and rbac', () => {
    const ids = new Set(identityAccessModules.map((m) => m.moduleId));
    expect(identityAccessModules.length).toBeGreaterThan(0);
    expect(ids.size).toBe(identityAccessModules.length);
    for (const req of ['wallet-auth', 'session-keys', 'profiles', 'rbac']) {
      expect(ids.has(req)).toBe(true);
    }
    expect(identityAccessModules.every((m) => m.domain === 'identity-access')).toBe(true);
  });
});
