import { describe, expect, it } from 'vitest';
import { securityComplianceOpsModules } from './index.js';

describe('security-compliance-ops domain modules', () => {
  it('contains distinct, well-formed modules including rate-limit, audit-logs, and analytics', () => {
    const ids = new Set(securityComplianceOpsModules.map((m) => m.moduleId));
    expect(securityComplianceOpsModules.length).toBeGreaterThan(0);
    expect(ids.size).toBe(securityComplianceOpsModules.length);
    for (const req of ['rate-limit', 'audit-logs', 'analytics']) {
      expect(ids.has(req)).toBe(true);
    }
    expect(securityComplianceOpsModules.every((m) => m.domain === 'security-compliance-ops')).toBe(true);
  });
});
