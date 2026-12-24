import { buildDomainModules } from '../../builder.js';

export const WALLETS_PAYMENTS_DOMAIN = 'wallets-payments' as const;
export const walletsPaymentsModules = buildDomainModules(WALLETS_PAYMENTS_DOMAIN);
