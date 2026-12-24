import { describe, expect, it } from 'vitest';
import { commsIntegrationsModules } from './index.js';

describe('comms-integrations domain modules', () => {
  it('contains distinct, well-formed modules including notifications', () => {
    const ids = new Set(commsIntegrationsModules.map((m) => m.moduleId));
    expect(commsIntegrationsModules.length).toBeGreaterThan(0);
    expect(ids.size).toBe(commsIntegrationsModules.length);
    expect(ids.has('notifications')).toBe(true);
    expect(commsIntegrationsModules.every((m) => m.domain === 'comms-integrations')).toBe(true);
  });
});
