import { buildDomainModules } from '../../builder.js';

export const TOKENS_ASSETS_DOMAIN = 'tokens-assets' as const;
export const tokensAssetsModules = buildDomainModules(TOKENS_ASSETS_DOMAIN);
