import { buildDomainModules } from '../../builder.js';

export const DATA_LOGIC_INTEROP_DOMAIN = 'data-logic-interop' as const;
export const dataLogicInteropModules = buildDomainModules(DATA_LOGIC_INTEROP_DOMAIN);
