import { describe, expect, it } from 'vitest';
import { nftMediaModules } from './index.js';

describe('nft-media domain modules', () => {
  it('contains distinct, well-formed NFT and media modules', () => {
    const ids = new Set(nftMediaModules.map((m) => m.moduleId));
    expect(nftMediaModules.length).toBeGreaterThan(0);
    expect(ids.size).toBe(nftMediaModules.length);
    expect(nftMediaModules.every((m) => m.domain === 'nft-media')).toBe(true);
  });
});
