import { buildDomainModules } from '../../builder.js';

export const DEFI_FINANCE_DOMAIN = 'defi-finance' as const;
export const defiFinanceModules = buildDomainModules(DEFI_FINANCE_DOMAIN);
