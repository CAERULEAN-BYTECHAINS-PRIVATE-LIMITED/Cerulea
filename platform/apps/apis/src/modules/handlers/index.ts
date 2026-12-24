import type { ModuleBackendHandler } from '../types.js';
import {
  gaslessRelayerHandler,
  profilesHandler,
  rbacHandler,
  sessionKeysHandler,
  walletAuthHandler,
} from './identity-handlers.js';
import {
  erc1155Handler,
  erc20Handler,
  erc4626Handler,
  erc721Handler,
} from './token-handlers.js';
import {
  proposalsHandler,
  treasuryHandler,
  votingHandler,
} from './governance-handlers.js';
import {
  analyticsHandler,
  auditLogsHandler,
  notificationsHandler,
  rateLimitHandler,
} from './ops-handlers.js';

const ALL_HANDLERS: readonly ModuleBackendHandler[] = [
  walletAuthHandler,
  sessionKeysHandler,
  profilesHandler,
  rbacHandler,
  gaslessRelayerHandler,
  erc20Handler,
  erc721Handler,
  erc1155Handler,
  erc4626Handler,
  proposalsHandler,
  votingHandler,
  treasuryHandler,
  notificationsHandler,
  rateLimitHandler,
  auditLogsHandler,
  analyticsHandler,
];

export const CORE_MODULE_HANDLERS: ReadonlyMap<string, ModuleBackendHandler> = new Map(
  ALL_HANDLERS.map((h) => [h.moduleId, h]),
);
