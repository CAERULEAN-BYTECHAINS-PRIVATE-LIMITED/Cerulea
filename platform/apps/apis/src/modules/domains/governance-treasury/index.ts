import { buildDomainModules } from '../../builder.js';

export const GOVERNANCE_TREASURY_DOMAIN = 'governance-treasury' as const;
export const governanceTreasuryModules = buildDomainModules(GOVERNANCE_TREASURY_DOMAIN);
