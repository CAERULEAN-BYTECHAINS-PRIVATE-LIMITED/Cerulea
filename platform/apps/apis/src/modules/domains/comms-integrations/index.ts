import { buildDomainModules } from '../../builder.js';

export const COMMS_INTEGRATIONS_DOMAIN = 'comms-integrations' as const;
export const commsIntegrationsModules = buildDomainModules(COMMS_INTEGRATIONS_DOMAIN);
