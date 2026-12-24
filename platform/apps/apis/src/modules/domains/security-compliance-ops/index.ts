import { buildDomainModules } from '../../builder.js';

export const SECURITY_COMPLIANCE_OPS_DOMAIN = 'security-compliance-ops' as const;
export const securityComplianceOpsModules = buildDomainModules(SECURITY_COMPLIANCE_OPS_DOMAIN);
