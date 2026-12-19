import { describe, expect, it } from 'vitest';
import { buildUnifiedManifest } from '@/lib/deployment-manifest-engine';

describe('AMF-008: Deployment Manifest Actions group', () => {
  it('lists canonical Reads, Writes, and transaction class strictly from compiler output', () => {
    const manifest = buildUnifiedManifest({
      projectName: 'Land Registry',
      blueprintHash: 'abc123def456',
      blueprint: {
        collections: [
          {
            name: 'parcels',
            privacyClass: 'open',
            storageClass: 'primary',
            fields: [{ name: 'parcel_id', kind: 'text', required: true }],
          },
        ],
        actions: [
          {
            name: 'transfer_parcel',
            params: [{ name: 'parcel_id', type: 'text' }],
            roles: ['registrar'],
          },
        ],
      },
      compiledManifest: {
        accessManifests: [
          {
            action: 'transfer_parcel',
            transactionClass: 'financial',
            reads: [{ collection: 'parcels', span: 'exact' }],
            writes: [
              { collection: 'parcels', span: 'exact' },
              { collection: 'audit_log', span: 'prefix' },
            ],
          },
        ],
      },
    });

    const actionsGroup = manifest.groups.find((g) => g.key === 'actions');
    expect(actionsGroup).toBeDefined();
    expect(actionsGroup!.items).toHaveLength(1);
    const item = actionsGroup!.items[0];
    expect(item.title).toContain('transfer_parcel');
    expect(item.detail).toContain('Class: financial');
    expect(item.detail).toContain('Reads: parcels (exact)');
    expect(item.detail).toContain('Writes: parcels (exact), audit_log (prefix)');
  });

  it('produces zero action items when compiler output is absent (no non-derived fallback)', () => {
    const manifest = buildUnifiedManifest({
      projectName: 'Uncompiled Project',
      blueprint: {
        actions: [{ name: 'raw_action', reads: ['parcels'], writes: ['parcels'] }],
      },
      compiledManifest: null,
    });

    const actionsGroup = manifest.groups.find((g) => g.key === 'actions');
    expect(actionsGroup).toBeDefined();
    expect(actionsGroup!.items).toHaveLength(0);
  });

  it('always emits all 12 canonical manifest groups', () => {
    const manifest = buildUnifiedManifest({ projectName: 'Minimal' });
    const keys = manifest.groups.map((g) => g.key);
    expect(keys).toEqual([
      'data',
      'actions',
      'workflows',
      'rules',
      'permissions',
      'interfaces',
      'integration',
      'chain',
      'infrastructure',
      'security',
      'modules',
      'cost',
    ]);
  });
});
