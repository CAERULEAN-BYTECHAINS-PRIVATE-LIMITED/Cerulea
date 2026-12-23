export type DivisionKey = 'dapps' | 'enterprise' | 'govt';

export interface ProjectSummary {
  id: string;
  name: string;
  slug?: string;
  description?: string | null;
  division?: string | null;
  status?: string | null;
  level?: number | string | null;
  updatedAt?: string | null;
  createdAt?: string | null;
  blueprintHash?: string | null;
  appId?: string | null;
}

export interface TemplateSummary {
  id: string;
  name: string;
  description?: string;
  division?: string;
  category?: string;
  entities?: number;
  workflows?: number;
  roles?: number;
  modules?: string[];
  posture?: string;
}

export interface ModuleItem {
  id: string;
  name: string;
  description?: string;
  category?: string;
  division?: string;
  dependencies?: string[];
  provides?: string[];
  status?: string;
}

export interface DraftRecord {
  id?: string;
  appId?: string | null;
  projectId?: string | null;
  step: string;
  payload?: Record<string, unknown>;
  updatedAt?: string;
}

export interface DeploymentSummary {
  id: string;
  projectId?: string;
  projectName?: string;
  name?: string;
  environment?: string;
  network?: string;
  status?: string;
  stage?: string;
  blueprintHash?: string;
  blockHeight?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface NetworkSummary {
  id: string;
  name: string;
  division?: string;
  chainId?: string | number;
  status?: string;
  blockHeight?: number;
  finalizedHeight?: number;
  validatorCount?: number;
  rpcUrl?: string;
  createdAt?: string;
}

export interface NodeSummary {
  id: string;
  name?: string;
  role?: string;
  status?: string;
  peerCount?: number;
  blockHeight?: number;
  finalizedHeight?: number;
  version?: string;
  region?: string;
  uptimeSeconds?: number;
  lastSeenAt?: string;
}

export interface ApiKeySummary {
  id: string;
  name: string;
  prefix?: string;
  scopes?: string[];
  status?: string;
  createdAt?: string;
  lastUsedAt?: string | null;
  expiresAt?: string | null;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  actor?: string;
  actorEmail?: string;
  target?: string;
  resource?: string;
  status?: string;
  severity?: string;
  createdAt?: string;
  timestamp?: string;
  metadata?: Record<string, unknown>;
}

export interface PricingTierLimits {
  validators?: number;
  seats?: number;
  projects?: number;
  storageGb?: number;
  transactionsPerMonth?: number;
  auditRetentionDays?: number;
  accessKeys?: number;
  aiAnswersPerMonth?: number;
}

export interface PricingAddOn {
  id: string;
  name: string;
  division: string;
  priceUsd?: number;
  interval?: string;
  monthlyFeeUsd?: number;
  eligibleTiers?: string[];
  maxQuantity?: number;
}

export interface PricingTier {
  id: string;
  division: string;
  name: string;
  priceUsd?: number;
  interval?: string;
  summary?: string;
  limits?: PricingTierLimits;
  rtoMinutes?: number;
  rpoMinutes?: number;
  features?: string[];
  highlighted?: boolean;
}

export interface SubscriptionInfo {
  id?: string;
  planId?: string;
  planName?: string;
  division?: string;
  status?: string;
  priceUsd?: number;
  interval?: string;
  currentPeriodStart?: string;
  currentPeriodEnd?: string;
}

export interface UserSessionInfo {
  id?: string;
  email?: string;
  name?: string;
  role?: string;
  twoFactorEnabled?: boolean;
  lastSignInAt?: string;
}

export interface GovernancePolicy {
  id: string;
  name: string;
  transactionClass?: string;
  thresholdPercent?: number;
  quorum?: number | string;
  status?: string;
  updatedAt?: string;
}

export interface ContractRecord {
  id: string;
  name: string;
  substrate?: string;
  version?: string;
  address?: string;
  hash?: string;
  status?: string;
  deployedAt?: string;
}

export interface SnapshotRecord {
  id: string;
  label?: string;
  blockHeight?: number;
  stateRoot?: string;
  sizeBytes?: number;
  createdAt?: string;
  status?: string;
}

export interface IntegrationRecord {
  id: string;
  name: string;
  provider?: string;
  category?: string;
  status?: string;
  endpoint?: string;
  lastVerifiedAt?: string;
}

export interface SupportTicket {
  id: string;
  subject: string;
  workspace?: string;
  priority?: string;
  status?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminUserSummary {
  id: string;
  email: string;
  name?: string;
  role?: string;
  status?: string;
  twoFactorEnabled?: boolean;
  lastSignInAt?: string;
  createdAt?: string;
}
