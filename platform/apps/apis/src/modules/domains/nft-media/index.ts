import { buildDomainModules } from '../../builder.js';

export const NFT_MEDIA_DOMAIN = 'nft-media' as const;
export const nftMediaModules = buildDomainModules(NFT_MEDIA_DOMAIN);
