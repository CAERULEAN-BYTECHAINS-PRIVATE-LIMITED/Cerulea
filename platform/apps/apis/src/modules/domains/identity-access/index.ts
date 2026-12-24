import { buildDomainModules } from '../../builder.js';

export const IDENTITY_ACCESS_DOMAIN = 'identity-access' as const;
export const identityAccessModules = buildDomainModules(IDENTITY_ACCESS_DOMAIN);
