import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { tExplorer } from './lib/i18n';
import { EXPLORER_NAV, classifySearchQuery, verifyContractSourceInBrowser, verifyInclusionProofInBrowser } from './lib/verify';

describe('Cerulea Explorer', () => {
  it('classifies block numbers, hashes, record keys, and accounts (EXP-003)', () => {
    expect(classifySearchQuery('42').targetSection).toBe('blocks');
    expect(classifySearchQuery('0x' + 'ab'.repeat(32)).targetSection).toBe('transactions');
    expect(classifySearchQuery('land_titles:parcel-1').targetSection).toBe('records');
    expect(classifySearchQuery('5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY').targetSection).toBe('accounts');
  });

  it('verifies Merkle inclusion proofs independently in the browser (EXP-010)', async () => {
    const recordObj = { collection: 'land_titles', key: 'parcel-1', owner: 'alice' };
    const recordJson = JSON.stringify(recordObj);
    const leafHex = crypto.createHash('sha256').update(recordJson).digest('hex');
    const siblingHex = 'cd'.repeat(32);
    const pairHex = [leafHex, siblingHex].sort().join('');
    const expectedRoot = '0x' + crypto.createHash('sha256').update(Buffer.from(pairHex, 'hex')).digest('hex');

    const ok = await verifyInclusionProofInBrowser(recordJson, expectedRoot, [`0x${siblingHex}`]);
    expect(ok.valid).toBe(true);
    expect(ok.computedRoot).toBe(expectedRoot);

    const tampered = await verifyInclusionProofInBrowser(JSON.stringify({ ...recordObj, owner: 'mallory' }), expectedRoot, [`0x${siblingHex}`]);
    expect(tampered.valid).toBe(false);

    const invalidJson = await verifyInclusionProofInBrowser('{bad json', expectedRoot);
    expect(invalidJson.valid).toBe(false);
  });

  it('resolves i18n message keys cleanly with English fallback (EXP-014)', () => {
    expect(tExplorer('explorer.title', 'en')).toBe('Cerulea Explorer');
    expect(tExplorer('explorer.nav.verify', 'hi')).toBe('Verify');
    expect(tExplorer('explorer.bridge.title', 'es')).toBe('Bridge messages');
    expect(tExplorer('explorer.tx.inclusionProof', 'fr')).toBe('Inclusion proof');
    expect(tExplorer('explorer.bridge.showPrivateSwitch', 'hi')).toBe('Show unpublished private chain messages');
    expect(tExplorer('explorer.overview.deployments', 'es')).toBe('Deployments');
    expect(EXPLORER_NAV.map((n) => n.id)).toEqual([
      'overview',
      'blocks',
      'transactions',
      'records',
      'accounts',
      'contracts',
      'validators',
      'governance',
      'verify',
    ]);
  });

  it('verifies contract Blueprint source against deployed hash (EXP-010)', async () => {
    const srcObj = { actions: [{ name: 'transfer' }], collections: [{ name: 'assets' }] };
    const canonical = JSON.stringify(srcObj, Object.keys(srcObj).sort());
    const expectedHash = crypto.createHash('sha256').update(canonical).digest('hex');

    const ok = await verifyContractSourceInBrowser(JSON.stringify(srcObj), expectedHash);
    expect(ok.valid).toBe(true);

    const mismatch = await verifyContractSourceInBrowser(JSON.stringify({ actions: [] }), expectedHash);
    expect(mismatch.valid).toBe(false);
  });
});
