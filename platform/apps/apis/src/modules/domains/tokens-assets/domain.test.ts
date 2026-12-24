import { describe, expect, it } from 'vitest';
import { tokensAssetsModules } from './index.js';

describe('tokens-assets domain modules', () => {
  it('contains distinct, well-formed token standard modules', () => {
    const ids = new Set(tokensAssetsModules.map((m) => m.moduleId));
    expect(tokensAssetsModules.length).toBeGreaterThan(0);
    expect(ids.size).toBe(tokensAssetsModules.length);
    for (const req of ['erc20', 'erc721', 'erc1155', 'erc4626']) {
      expect(ids.has(req)).toBe(true);
    }
    expect(tokensAssetsModules.every((m) => m.domain === 'tokens-assets')).toBe(true);
  });
});
