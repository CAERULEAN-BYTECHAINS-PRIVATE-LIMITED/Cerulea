import { buildDomainModules } from '../../builder.js';

export const VERTICALS_DOMAIN = 'verticals' as const;
export const verticalsModules = buildDomainModules(VERTICALS_DOMAIN);
