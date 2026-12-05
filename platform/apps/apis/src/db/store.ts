import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as pgSchema from './pg-schema.js';

export type Division = 'dapps' | 'enterprise' | 'govt';

export interface UserRow {
  id: string;
  email: string;
  passwordHash: string;
  name: string;
  company: string | null;
  role: string | null;
  totpSecret: string;
  totpEnabled: boolean;
  totpLastStep: number;
  recoveryCodesJson: string;
  failedAttempts: number;
  lockedUntil: string | null;
  createdAt: string;
  updatedAt: string;
  rowVersion: number;
}

export interface SessionRow {
  id: string;
  userId: string;
  familyId: string;
  refreshTokenHash: string;
  deviceHash: string;
  networkGroup: string;
  rotationCount: number;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
  updatedAt: string;
  rowVersion: number;
}

export interface WorkspaceRow {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  division: Division;
  tier: string;
  state: string;
  createdAt: string;
  updatedAt: string;
  rowVersion: number;
}

export interface ProjectRow {
  id: string;
  workspaceId: string;
  userId: string;
  division: Division;
  name: string;
  slug: string;
  description: string;
  projectType: 'dapp' | 'blockchain';
  status: string;
  blueprintJson: string;
  blueprintHash: string;
  blueprintVersion: number;
  buildStateJson: string;
  createdAt: string;
  updatedAt: string;
  rowVersion: number;
}

export interface CheckpointRow {
  id: string;
  projectId: string;
  contentAddress: string;
  blueprintJson: string;
  patchJson: string;
  cause: string;
  authorId: string;
  authorKind: 'user' | 'cerulea_ai';
  label: string;
  createdAt: string;
  updatedAt: string;
  rowVersion: number;
}

export interface DeploymentRow {
  id: string;
  projectId: string;
  workspaceId: string;
  actorId: string;
  blueprintHash: string;
  manifestJson: string;
  target: string;
  status: string;
  stagesJson: string;
  liveAddress: string | null;
  durationMs: number | null;
  createdAt: string;
  updatedAt: string;
  rowVersion: number;
}

export interface AuditEventRow {
  id: string;
  actorId: string | null;
  workspaceId: string | null;
  projectId: string | null;
  action: string;
  outcome: 'success' | 'refused' | 'failed';
  networkAddress: string;
  detailsJson: string;
  createdAt: string;
  updatedAt: string;
  rowVersion: number;
}

export interface ApisStore {
  readonly backend: 'postgres' | 'sqlite';
  init(): Promise<void>;
  ping(): Promise<boolean>;
  close(): Promise<void>;

  // Users
  findUserByEmail(email: string): Promise<UserRow | null>;
  findUserById(id: string): Promise<UserRow | null>;
  createUser(user: Omit<UserRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<UserRow>;
  activateUserTotp(userId: string, step: number): Promise<void>;
  recordFailedLogin(userId: string, maxAttempts: number, lockMinutes: number): Promise<void>;
  resetFailedLogin(userId: string, step?: number): Promise<void>;
  updateUserProfile(userId: string, patch: { name?: string; company?: string | null; role?: string | null }): Promise<UserRow | null>;
  updateUserPassword(userId: string, newPasswordHash: string): Promise<void>;
  deleteUser(userId: string): Promise<void>;

  // Sessions
  createSession(session: Omit<SessionRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<SessionRow>;
  findSessionById(id: string): Promise<SessionRow | null>;
  findSessionByRefreshHash(hash: string): Promise<SessionRow | null>;
  listUserSessions(userId: string): Promise<SessionRow[]>;
  rotateSession(sessionId: string, newRefreshHash: string, newExpiresAt: string): Promise<SessionRow | null>;
  revokeSession(sessionId: string): Promise<void>;
  revokeAllUserSessions(userId: string): Promise<void>;

  // Workspaces
  listWorkspacesForUser(userId: string, division?: Division): Promise<WorkspaceRow[]>;
  findWorkspaceById(id: string): Promise<WorkspaceRow | null>;
  findWorkspaceForDivision(ownerId: string, division: Division): Promise<WorkspaceRow | null>;
  createWorkspace(ws: Omit<WorkspaceRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<WorkspaceRow>;

  // Projects
  listProjectsForUser(userId: string, division?: Division): Promise<ProjectRow[]>;
  findProjectById(id: string): Promise<ProjectRow | null>;
  createProject(project: Omit<ProjectRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<ProjectRow>;
  updateProjectBlueprint(
    projectId: string,
    expectedVersion: number,
    blueprintJson: string,
    blueprintHash: string
  ): Promise<{ updated: boolean; currentVersion: number; project: ProjectRow | null }>;
  updateProjectBuildState(
    projectId: string,
    buildStateJson: string,
    status?: string
  ): Promise<ProjectRow | null>;

  // Checkpoints
  listCheckpoints(projectId: string): Promise<CheckpointRow[]>;
  findCheckpointById(id: string): Promise<CheckpointRow | null>;
  createCheckpoint(cp: Omit<CheckpointRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<CheckpointRow>;
  renameCheckpoint(id: string, label: string): Promise<CheckpointRow | null>;

  // Deployments
  listDeployments(projectId?: string): Promise<DeploymentRow[]>;
  findDeploymentById(id: string): Promise<DeploymentRow | null>;
  createDeployment(dep: Omit<DeploymentRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<DeploymentRow>;
  updateDeployment(
    id: string,
    patch: { status: string; stagesJson: string; liveAddress?: string | null; durationMs?: number | null }
  ): Promise<DeploymentRow | null>;

  // Audit
  writeAuditEvent(ev: Omit<AuditEventRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<AuditEventRow>;
  listAuditEvents(limit?: number): Promise<AuditEventRow[]>;

  // Workspace RBAC (API-022..023)
  upsertWorkspaceMember(member: { id: string; workspaceId: string; userId: string; role: string }): Promise<void>;
  listWorkspaceMembers(workspaceId: string): Promise<Array<{ id: string; workspaceId: string; userId: string; role: string; createdAt: string }>>;
  getWorkspaceMemberRole(workspaceId: string, userId: string): Promise<string | null>;
  removeWorkspaceMember(workspaceId: string, userId: string): Promise<void>;
  transferWorkspaceOwnership(workspaceId: string, newOwnerId: string): Promise<WorkspaceRow | null>;
  deleteWorkspace(workspaceId: string): Promise<void>;

  // Generated Surface Records & Webhooks (API-075..078)
  insertDeploymentRecord(rec: { id: string; deploymentId: string; collection: string; recordKey: string; dataJson: string; actorId: string }): Promise<void>;
  listDeploymentRecords(deploymentId: string, collection?: string, limit?: number, offset?: number): Promise<Array<{ id: string; deploymentId: string; collection: string; recordKey: string; dataJson: string; actorId: string; createdAt: string }>>;
  createWebhook(wh: { id: string; deploymentId: string; targetUrl: string; eventsJson: string; secretHash: string }): Promise<void>;
  listWebhooks(deploymentId: string): Promise<Array<{ id: string; deploymentId: string; targetUrl: string; eventsJson: string; createdAt: string }>>;
  recordWebhookDelivery(del: { id: string; webhookId: string; deploymentId: string; eventType: string; statusCode: number; ok: boolean }): Promise<void>;
  listWebhookDeliveries(deploymentId: string): Promise<Array<{ id: string; webhookId: string; eventType: string; statusCode: number; ok: boolean; createdAt: string }>>;

  // Access Keys (API-082, DSH-009)
  createAccessKey(key: { id: string; workspaceId: string; name: string; keyHash: string; prefix: string; scopesJson: string; rateLimit: number; expiresAt: string | null }): Promise<void>;
  listAccessKeys(workspaceId: string): Promise<Array<{ id: string; workspaceId: string; name: string; prefix: string; scopesJson: string; rateLimit: number; expiresAt: string | null; revokedAt: string | null; createdAt: string }>>;
  findAccessKeyByHash(keyHash: string): Promise<{ id: string; workspaceId: string; scopesJson: string; rateLimit: number; expiresAt: string | null; revokedAt: string | null } | null>;
  revokeAccessKey(id: string, workspaceId: string): Promise<void>;

  // Support Requests (DSH-013)
  createSupportRequest(reqRow: { id: string; workspaceId: string; actorId: string; subject: string; details: string }): Promise<void>;
  listSupportRequests(workspaceId?: string): Promise<Array<{ id: string; workspaceId: string; actorId: string; subject: string; details: string; status: string; createdAt: string }>>;
  closeSupportRequest(id: string): Promise<void>;

  // Operator metadata reads (API-096, excludes customer records)
  listAllUsers(): Promise<Array<{ id: string; email: string; name: string; totpEnabled: boolean; createdAt: string }>>;
  listAllProjects(): Promise<Array<{ id: string; workspaceId: string; name: string; division: string; projectType: string; status: string; blueprintVersion: number; createdAt: string }>>;

  // Persistent KV State (for transient recovery tokens, spent refresh hashes)
  getStateJson<T>(key: string): Promise<T | null>;
  setStateJson(key: string, value: unknown): Promise<void>;
  deleteStateKey(key: string): Promise<void>;

  // Normalized Billing Tables (API-002, API-055..064)
  upsertSubscription(sub: { id: string; workspaceId: string; division: string; tierId: string; status: string; cancelAtPeriodEnd: boolean; addOnsJson: string; dunningNoticesJson: string }): Promise<void>;
  getSubscription(workspaceId: string): Promise<{ id: string; workspaceId: string; division: string; tierId: string; status: string; cancelAtPeriodEnd: boolean; addOnsJson: string; dunningNoticesJson: string; updatedAt: string } | null>;
  insertInvoice(inv: { id: string; workspaceId: string; tierId: string; status: string; totalUsd: number; linesJson: string; viewAddress: string; documentAddress: string }): Promise<void>;
  listInvoices(workspaceId: string): Promise<Array<{ id: string; workspaceId: string; tierId: string; status: string; totalUsd: number; linesJson: string; viewAddress: string; documentAddress: string; createdAt: string }>>;

  // Normalized Licensing & Usage Tables (API-050..054)
  incrementLicenceSequence(deploymentId: string): Promise<number>;
  setDeploymentSuspended(deploymentId: string, suspended: boolean): Promise<void>;
  isDeploymentSuspended(deploymentId: string): Promise<boolean>;
  recordTenantUsage(tenantId: string, delta: Partial<{ transactions: number; requests: number; storageMb: number; seats: number; validators: number }>): Promise<{ transactions: number; requests: number; storageMb: number; seats: number; validators: number }>;
  getTenantUsage(tenantId: string): Promise<{ transactions: number; requests: number; storageMb: number; seats: number; validators: number }>;

  // Normalized Relayer Tables (API-046..049)
  claimRelayerNonce(nonceKey: string, deploymentId: string, authoriser: string): Promise<boolean>;
  getRelayerCount(quotaKey: string): Promise<number>;
  incrementRelayerCount(quotaKey: string): Promise<number>;
  setRelayerThrottled(quotaKey: string, throttled: boolean): Promise<void>;
  isRelayerThrottled(quotaKey: string): Promise<boolean>;

  // Normalized Telemetry Tables (API-095)
  insertTelemetrySample(sample: { id: string; deploymentId: string; recordedAt: string; ok: boolean; latencyMs: number; errorRatePct: number }): Promise<void>;
  listTelemetrySamples(deploymentId: string, limit?: number): Promise<Array<{ deploymentId: string; recordedAt: string; ok: boolean; latencyMs: number; errorRatePct: number }>>;
  insertTelemetryAlert(alert: { id: string; deploymentId: string; severity: 'warning' | 'critical'; rule: string; message: string; raisedAt: string }): Promise<void>;
  listTelemetryAlerts(deploymentId?: string, limit?: number): Promise<Array<{ id: string; deploymentId: string; severity: 'warning' | 'critical'; rule: string; message: string; raisedAt: string }>>;

  // Normalized Workspace Invites, Roles, Settings, Project Drafts/Logic & Payment Methods
  createWorkspaceInvite(inv: { id: string; workspaceId: string; email: string; role: string }): Promise<void>;
  listWorkspaceInvites(workspaceId: string): Promise<Array<{ id: string; email: string; role: string; status: string; acceptedBy?: string | null }>>;
  acceptWorkspaceInvite(workspaceId: string, inviteId: string, userId: string): Promise<void>;
  deleteWorkspaceInvite(workspaceId: string, inviteId: string): Promise<void>;

  createWorkspaceRole(role: { id: string; workspaceId: string; name: string; scopes: string[] }): Promise<void>;
  listWorkspaceRoles(workspaceId: string): Promise<Array<{ id: string; name: string; scopes: string[] }>>;
  updateWorkspaceRole(workspaceId: string, roleId: string, patch: { name?: string; scopes?: string[] }): Promise<{ id: string; name: string; scopes: string[] } | null>;
  deleteWorkspaceRole(workspaceId: string, roleId: string): Promise<void>;

  getWorkspaceSettings(workspaceId: string): Promise<Record<string, unknown>>;
  upsertWorkspaceSettings(workspaceId: string, settings: Record<string, unknown>): Promise<void>;

  getProjectDraft(projectId: string): Promise<Record<string, unknown> | null>;
  upsertProjectDraft(projectId: string, draft: Record<string, unknown> | null): Promise<void>;
  getProjectLogic(projectId: string): Promise<unknown[]>;
  upsertProjectLogic(projectId: string, flows: unknown[]): Promise<void>;

  createPaymentMethod(pm: { id: string; userId: string; brand: string; last4: string }): Promise<void>;
  listPaymentMethods(userId: string): Promise<Array<{ id: string; brand: string; last4: string }>>;
  deletePaymentMethod(userId: string, pmId: string): Promise<void>;
}

const PG_DDL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  company TEXT,
  role TEXT,
  totp_secret TEXT NOT NULL,
  totp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  totp_last_step INTEGER NOT NULL DEFAULT 0,
  recovery_codes_json TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS workspace_members (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1,
  UNIQUE(workspace_id, user_id)
);
CREATE TABLE IF NOT EXISTS deployment_records (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  collection TEXT NOT NULL,
  record_key TEXT NOT NULL,
  data_json TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhooks (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  target_url TEXT NOT NULL,
  events_json TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  webhook_id TEXT NOT NULL,
  deployment_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  ok BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS access_keys (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  scopes_json TEXT NOT NULL,
  rate_limit INTEGER NOT NULL DEFAULT 1000,
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS support_requests (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS kv_state (
  state_key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL UNIQUE,
  division TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  add_ons_json TEXT NOT NULL DEFAULT '{}',
  dunning_notices_json TEXT NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid',
  total_usd INTEGER NOT NULL,
  lines_json TEXT NOT NULL DEFAULT '[]',
  view_address TEXT NOT NULL,
  document_address TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS licence_state (
  deployment_id TEXT PRIMARY KEY,
  sequence INTEGER NOT NULL DEFAULT 0,
  suspended BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS tenant_usage (
  tenant_id TEXT PRIMARY KEY,
  transactions INTEGER NOT NULL DEFAULT 0,
  requests INTEGER NOT NULL DEFAULT 0,
  storage_mb INTEGER NOT NULL DEFAULT 0,
  seats INTEGER NOT NULL DEFAULT 1,
  validators INTEGER NOT NULL DEFAULT 3,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_nonces (
  nonce_key TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  authoriser TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_quotas (
  quota_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  throttled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  family_id TEXT NOT NULL,
  refresh_token_hash TEXT NOT NULL,
  device_hash TEXT NOT NULL,
  network_group TEXT NOT NULL,
  rotation_count INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS workspace_members (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1,
  UNIQUE(workspace_id, user_id)
);
CREATE TABLE IF NOT EXISTS deployment_records (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  collection TEXT NOT NULL,
  record_key TEXT NOT NULL,
  data_json TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhooks (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  target_url TEXT NOT NULL,
  events_json TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  webhook_id TEXT NOT NULL,
  deployment_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  ok BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS access_keys (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  scopes_json TEXT NOT NULL,
  rate_limit INTEGER NOT NULL DEFAULT 1000,
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS support_requests (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS kv_state (
  state_key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL UNIQUE,
  division TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  add_ons_json TEXT NOT NULL DEFAULT '{}',
  dunning_notices_json TEXT NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid',
  total_usd INTEGER NOT NULL,
  lines_json TEXT NOT NULL DEFAULT '[]',
  view_address TEXT NOT NULL,
  document_address TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS licence_state (
  deployment_id TEXT PRIMARY KEY,
  sequence INTEGER NOT NULL DEFAULT 0,
  suspended BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS tenant_usage (
  tenant_id TEXT PRIMARY KEY,
  transactions INTEGER NOT NULL DEFAULT 0,
  requests INTEGER NOT NULL DEFAULT 0,
  storage_mb INTEGER NOT NULL DEFAULT 0,
  seats INTEGER NOT NULL DEFAULT 1,
  validators INTEGER NOT NULL DEFAULT 3,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_nonces (
  nonce_key TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  authoriser TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_quotas (
  quota_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  throttled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
);
CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  division TEXT NOT NULL,
  tier TEXT NOT NULL DEFAULT 'public_dapps',
  state TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS workspace_members (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1,
  UNIQUE(workspace_id, user_id)
);
CREATE TABLE IF NOT EXISTS deployment_records (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  collection TEXT NOT NULL,
  record_key TEXT NOT NULL,
  data_json TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhooks (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  target_url TEXT NOT NULL,
  events_json TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  webhook_id TEXT NOT NULL,
  deployment_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  ok BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS access_keys (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  scopes_json TEXT NOT NULL,
  rate_limit INTEGER NOT NULL DEFAULT 1000,
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS support_requests (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS kv_state (
  state_key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL UNIQUE,
  division TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  add_ons_json TEXT NOT NULL DEFAULT '{}',
  dunning_notices_json TEXT NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid',
  total_usd INTEGER NOT NULL,
  lines_json TEXT NOT NULL DEFAULT '[]',
  view_address TEXT NOT NULL,
  document_address TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS licence_state (
  deployment_id TEXT PRIMARY KEY,
  sequence INTEGER NOT NULL DEFAULT 0,
  suspended BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS tenant_usage (
  tenant_id TEXT PRIMARY KEY,
  transactions INTEGER NOT NULL DEFAULT 0,
  requests INTEGER NOT NULL DEFAULT 0,
  storage_mb INTEGER NOT NULL DEFAULT 0,
  seats INTEGER NOT NULL DEFAULT 1,
  validators INTEGER NOT NULL DEFAULT 3,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_nonces (
  nonce_key TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  authoriser TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_quotas (
  quota_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  throttled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  division TEXT NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  project_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  blueprint_json TEXT NOT NULL,
  blueprint_hash TEXT NOT NULL,
  blueprint_version INTEGER NOT NULL DEFAULT 1,
  build_state_json TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS workspace_members (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1,
  UNIQUE(workspace_id, user_id)
);
CREATE TABLE IF NOT EXISTS deployment_records (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  collection TEXT NOT NULL,
  record_key TEXT NOT NULL,
  data_json TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhooks (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  target_url TEXT NOT NULL,
  events_json TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  webhook_id TEXT NOT NULL,
  deployment_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  ok BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS access_keys (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  scopes_json TEXT NOT NULL,
  rate_limit INTEGER NOT NULL DEFAULT 1000,
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS support_requests (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS kv_state (
  state_key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL UNIQUE,
  division TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  add_ons_json TEXT NOT NULL DEFAULT '{}',
  dunning_notices_json TEXT NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid',
  total_usd INTEGER NOT NULL,
  lines_json TEXT NOT NULL DEFAULT '[]',
  view_address TEXT NOT NULL,
  document_address TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS licence_state (
  deployment_id TEXT PRIMARY KEY,
  sequence INTEGER NOT NULL DEFAULT 0,
  suspended BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS tenant_usage (
  tenant_id TEXT PRIMARY KEY,
  transactions INTEGER NOT NULL DEFAULT 0,
  requests INTEGER NOT NULL DEFAULT 0,
  storage_mb INTEGER NOT NULL DEFAULT 0,
  seats INTEGER NOT NULL DEFAULT 1,
  validators INTEGER NOT NULL DEFAULT 3,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_nonces (
  nonce_key TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  authoriser TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_quotas (
  quota_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  throttled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
);
CREATE TABLE IF NOT EXISTS checkpoints (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  content_address TEXT NOT NULL,
  blueprint_json TEXT NOT NULL,
  patch_json TEXT NOT NULL DEFAULT '{}',
  cause TEXT NOT NULL,
  author_id TEXT NOT NULL,
  author_kind TEXT NOT NULL DEFAULT 'user',
  label TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS workspace_members (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1,
  UNIQUE(workspace_id, user_id)
);
CREATE TABLE IF NOT EXISTS deployment_records (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  collection TEXT NOT NULL,
  record_key TEXT NOT NULL,
  data_json TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhooks (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  target_url TEXT NOT NULL,
  events_json TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  webhook_id TEXT NOT NULL,
  deployment_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  ok BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS access_keys (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  scopes_json TEXT NOT NULL,
  rate_limit INTEGER NOT NULL DEFAULT 1000,
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS support_requests (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS kv_state (
  state_key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL UNIQUE,
  division TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  add_ons_json TEXT NOT NULL DEFAULT '{}',
  dunning_notices_json TEXT NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid',
  total_usd INTEGER NOT NULL,
  lines_json TEXT NOT NULL DEFAULT '[]',
  view_address TEXT NOT NULL,
  document_address TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS licence_state (
  deployment_id TEXT PRIMARY KEY,
  sequence INTEGER NOT NULL DEFAULT 0,
  suspended BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS tenant_usage (
  tenant_id TEXT PRIMARY KEY,
  transactions INTEGER NOT NULL DEFAULT 0,
  requests INTEGER NOT NULL DEFAULT 0,
  storage_mb INTEGER NOT NULL DEFAULT 0,
  seats INTEGER NOT NULL DEFAULT 1,
  validators INTEGER NOT NULL DEFAULT 3,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_nonces (
  nonce_key TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  authoriser TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_quotas (
  quota_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  throttled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
);
CREATE TABLE IF NOT EXISTS deployments (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  blueprint_hash TEXT NOT NULL,
  manifest_json TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT 'local',
  status TEXT NOT NULL DEFAULT 'pending',
  stages_json TEXT NOT NULL DEFAULT '[]',
  live_address TEXT,
  duration_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS workspace_members (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1,
  UNIQUE(workspace_id, user_id)
);
CREATE TABLE IF NOT EXISTS deployment_records (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  collection TEXT NOT NULL,
  record_key TEXT NOT NULL,
  data_json TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhooks (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  target_url TEXT NOT NULL,
  events_json TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  webhook_id TEXT NOT NULL,
  deployment_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  ok BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS access_keys (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  scopes_json TEXT NOT NULL,
  rate_limit INTEGER NOT NULL DEFAULT 1000,
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS support_requests (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS kv_state (
  state_key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL UNIQUE,
  division TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  add_ons_json TEXT NOT NULL DEFAULT '{}',
  dunning_notices_json TEXT NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid',
  total_usd INTEGER NOT NULL,
  lines_json TEXT NOT NULL DEFAULT '[]',
  view_address TEXT NOT NULL,
  document_address TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS licence_state (
  deployment_id TEXT PRIMARY KEY,
  sequence INTEGER NOT NULL DEFAULT 0,
  suspended BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS tenant_usage (
  tenant_id TEXT PRIMARY KEY,
  transactions INTEGER NOT NULL DEFAULT 0,
  requests INTEGER NOT NULL DEFAULT 0,
  storage_mb INTEGER NOT NULL DEFAULT 0,
  seats INTEGER NOT NULL DEFAULT 1,
  validators INTEGER NOT NULL DEFAULT 3,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_nonces (
  nonce_key TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  authoriser TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_quotas (
  quota_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  throttled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
);
CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  workspace_id TEXT,
  project_id TEXT,
  action TEXT NOT NULL,
  outcome TEXT NOT NULL,
  network_address TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS workspace_members (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1,
  UNIQUE(workspace_id, user_id)
);
CREATE TABLE IF NOT EXISTS deployment_records (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  collection TEXT NOT NULL,
  record_key TEXT NOT NULL,
  data_json TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhooks (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  target_url TEXT NOT NULL,
  events_json TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  webhook_id TEXT NOT NULL,
  deployment_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  ok BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS access_keys (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  scopes_json TEXT NOT NULL,
  rate_limit INTEGER NOT NULL DEFAULT 1000,
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS support_requests (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS kv_state (
  state_key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL UNIQUE,
  division TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  add_ons_json TEXT NOT NULL DEFAULT '{}',
  dunning_notices_json TEXT NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid',
  total_usd INTEGER NOT NULL,
  lines_json TEXT NOT NULL DEFAULT '[]',
  view_address TEXT NOT NULL,
  document_address TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS licence_state (
  deployment_id TEXT PRIMARY KEY,
  sequence INTEGER NOT NULL DEFAULT 0,
  suspended BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS tenant_usage (
  tenant_id TEXT PRIMARY KEY,
  transactions INTEGER NOT NULL DEFAULT 0,
  requests INTEGER NOT NULL DEFAULT 0,
  storage_mb INTEGER NOT NULL DEFAULT 0,
  seats INTEGER NOT NULL DEFAULT 1,
  validators INTEGER NOT NULL DEFAULT 3,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_nonces (
  nonce_key TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  authoriser TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_quotas (
  quota_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  throttled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS telemetry_samples (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  ok BOOLEAN NOT NULL,
  latency_ms INTEGER NOT NULL,
  error_rate_pct INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS telemetry_alerts (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  severity TEXT NOT NULL,
  rule TEXT NOT NULL,
  message TEXT NOT NULL,
  raised_at TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS workspace_invites (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  accepted_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS workspace_roles (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  scopes_json TEXT NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS workspace_settings (
  workspace_id TEXT PRIMARY KEY,
  settings_json TEXT NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS project_drafts (
  project_id TEXT PRIMARY KEY,
  draft_json TEXT,
  logic_json TEXT NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS payment_methods (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  brand TEXT NOT NULL,
  last4 TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  row_version INTEGER NOT NULL DEFAULT 1
);
`;

const SQLITE_DDL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  company TEXT,
  role TEXT,
  totp_secret TEXT NOT NULL,
  totp_enabled INTEGER NOT NULL DEFAULT 0,
  totp_last_step INTEGER NOT NULL DEFAULT 0,
  recovery_codes_json TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS workspace_members (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1,
  UNIQUE(workspace_id, user_id)
);
CREATE TABLE IF NOT EXISTS deployment_records (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  collection TEXT NOT NULL,
  record_key TEXT NOT NULL,
  data_json TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhooks (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  target_url TEXT NOT NULL,
  events_json TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  webhook_id TEXT NOT NULL,
  deployment_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  ok INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS access_keys (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  scopes_json TEXT NOT NULL,
  rate_limit INTEGER NOT NULL DEFAULT 1000,
  expires_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS support_requests (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS kv_state (
  state_key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL UNIQUE,
  division TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  add_ons_json TEXT NOT NULL DEFAULT '{}',
  dunning_notices_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid',
  total_usd INTEGER NOT NULL,
  lines_json TEXT NOT NULL DEFAULT '[]',
  view_address TEXT NOT NULL,
  document_address TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS licence_state (
  deployment_id TEXT PRIMARY KEY,
  sequence INTEGER NOT NULL DEFAULT 0,
  suspended INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS tenant_usage (
  tenant_id TEXT PRIMARY KEY,
  transactions INTEGER NOT NULL DEFAULT 0,
  requests INTEGER NOT NULL DEFAULT 0,
  storage_mb INTEGER NOT NULL DEFAULT 0,
  seats INTEGER NOT NULL DEFAULT 1,
  validators INTEGER NOT NULL DEFAULT 3,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_nonces (
  nonce_key TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  authoriser TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_quotas (
  quota_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  throttled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  family_id TEXT NOT NULL,
  refresh_token_hash TEXT NOT NULL,
  device_hash TEXT NOT NULL,
  network_group TEXT NOT NULL,
  rotation_count INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS workspace_members (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1,
  UNIQUE(workspace_id, user_id)
);
CREATE TABLE IF NOT EXISTS deployment_records (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  collection TEXT NOT NULL,
  record_key TEXT NOT NULL,
  data_json TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhooks (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  target_url TEXT NOT NULL,
  events_json TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  webhook_id TEXT NOT NULL,
  deployment_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  ok INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS access_keys (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  scopes_json TEXT NOT NULL,
  rate_limit INTEGER NOT NULL DEFAULT 1000,
  expires_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS support_requests (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS kv_state (
  state_key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL UNIQUE,
  division TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  add_ons_json TEXT NOT NULL DEFAULT '{}',
  dunning_notices_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid',
  total_usd INTEGER NOT NULL,
  lines_json TEXT NOT NULL DEFAULT '[]',
  view_address TEXT NOT NULL,
  document_address TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS licence_state (
  deployment_id TEXT PRIMARY KEY,
  sequence INTEGER NOT NULL DEFAULT 0,
  suspended INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS tenant_usage (
  tenant_id TEXT PRIMARY KEY,
  transactions INTEGER NOT NULL DEFAULT 0,
  requests INTEGER NOT NULL DEFAULT 0,
  storage_mb INTEGER NOT NULL DEFAULT 0,
  seats INTEGER NOT NULL DEFAULT 1,
  validators INTEGER NOT NULL DEFAULT 3,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_nonces (
  nonce_key TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  authoriser TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_quotas (
  quota_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  throttled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  division TEXT NOT NULL,
  tier TEXT NOT NULL DEFAULT 'public_dapps',
  state TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS workspace_members (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1,
  UNIQUE(workspace_id, user_id)
);
CREATE TABLE IF NOT EXISTS deployment_records (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  collection TEXT NOT NULL,
  record_key TEXT NOT NULL,
  data_json TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhooks (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  target_url TEXT NOT NULL,
  events_json TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  webhook_id TEXT NOT NULL,
  deployment_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  ok INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS access_keys (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  scopes_json TEXT NOT NULL,
  rate_limit INTEGER NOT NULL DEFAULT 1000,
  expires_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS support_requests (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS kv_state (
  state_key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL UNIQUE,
  division TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  add_ons_json TEXT NOT NULL DEFAULT '{}',
  dunning_notices_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid',
  total_usd INTEGER NOT NULL,
  lines_json TEXT NOT NULL DEFAULT '[]',
  view_address TEXT NOT NULL,
  document_address TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS licence_state (
  deployment_id TEXT PRIMARY KEY,
  sequence INTEGER NOT NULL DEFAULT 0,
  suspended INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS tenant_usage (
  tenant_id TEXT PRIMARY KEY,
  transactions INTEGER NOT NULL DEFAULT 0,
  requests INTEGER NOT NULL DEFAULT 0,
  storage_mb INTEGER NOT NULL DEFAULT 0,
  seats INTEGER NOT NULL DEFAULT 1,
  validators INTEGER NOT NULL DEFAULT 3,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_nonces (
  nonce_key TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  authoriser TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_quotas (
  quota_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  throttled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  division TEXT NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  project_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  blueprint_json TEXT NOT NULL,
  blueprint_hash TEXT NOT NULL,
  blueprint_version INTEGER NOT NULL DEFAULT 1,
  build_state_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS workspace_members (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1,
  UNIQUE(workspace_id, user_id)
);
CREATE TABLE IF NOT EXISTS deployment_records (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  collection TEXT NOT NULL,
  record_key TEXT NOT NULL,
  data_json TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhooks (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  target_url TEXT NOT NULL,
  events_json TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  webhook_id TEXT NOT NULL,
  deployment_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  ok INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS access_keys (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  scopes_json TEXT NOT NULL,
  rate_limit INTEGER NOT NULL DEFAULT 1000,
  expires_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS support_requests (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS kv_state (
  state_key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL UNIQUE,
  division TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  add_ons_json TEXT NOT NULL DEFAULT '{}',
  dunning_notices_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid',
  total_usd INTEGER NOT NULL,
  lines_json TEXT NOT NULL DEFAULT '[]',
  view_address TEXT NOT NULL,
  document_address TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS licence_state (
  deployment_id TEXT PRIMARY KEY,
  sequence INTEGER NOT NULL DEFAULT 0,
  suspended INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS tenant_usage (
  tenant_id TEXT PRIMARY KEY,
  transactions INTEGER NOT NULL DEFAULT 0,
  requests INTEGER NOT NULL DEFAULT 0,
  storage_mb INTEGER NOT NULL DEFAULT 0,
  seats INTEGER NOT NULL DEFAULT 1,
  validators INTEGER NOT NULL DEFAULT 3,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_nonces (
  nonce_key TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  authoriser TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_quotas (
  quota_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  throttled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS checkpoints (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  content_address TEXT NOT NULL,
  blueprint_json TEXT NOT NULL,
  patch_json TEXT NOT NULL DEFAULT '{}',
  cause TEXT NOT NULL,
  author_id TEXT NOT NULL,
  author_kind TEXT NOT NULL DEFAULT 'user',
  label TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS workspace_members (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1,
  UNIQUE(workspace_id, user_id)
);
CREATE TABLE IF NOT EXISTS deployment_records (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  collection TEXT NOT NULL,
  record_key TEXT NOT NULL,
  data_json TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhooks (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  target_url TEXT NOT NULL,
  events_json TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  webhook_id TEXT NOT NULL,
  deployment_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  ok INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS access_keys (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  scopes_json TEXT NOT NULL,
  rate_limit INTEGER NOT NULL DEFAULT 1000,
  expires_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS support_requests (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS kv_state (
  state_key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL UNIQUE,
  division TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  add_ons_json TEXT NOT NULL DEFAULT '{}',
  dunning_notices_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid',
  total_usd INTEGER NOT NULL,
  lines_json TEXT NOT NULL DEFAULT '[]',
  view_address TEXT NOT NULL,
  document_address TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS licence_state (
  deployment_id TEXT PRIMARY KEY,
  sequence INTEGER NOT NULL DEFAULT 0,
  suspended INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS tenant_usage (
  tenant_id TEXT PRIMARY KEY,
  transactions INTEGER NOT NULL DEFAULT 0,
  requests INTEGER NOT NULL DEFAULT 0,
  storage_mb INTEGER NOT NULL DEFAULT 0,
  seats INTEGER NOT NULL DEFAULT 1,
  validators INTEGER NOT NULL DEFAULT 3,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_nonces (
  nonce_key TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  authoriser TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_quotas (
  quota_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  throttled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS deployments (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  blueprint_hash TEXT NOT NULL,
  manifest_json TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT 'local',
  status TEXT NOT NULL DEFAULT 'pending',
  stages_json TEXT NOT NULL DEFAULT '[]',
  live_address TEXT,
  duration_ms INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS workspace_members (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1,
  UNIQUE(workspace_id, user_id)
);
CREATE TABLE IF NOT EXISTS deployment_records (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  collection TEXT NOT NULL,
  record_key TEXT NOT NULL,
  data_json TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhooks (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  target_url TEXT NOT NULL,
  events_json TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  webhook_id TEXT NOT NULL,
  deployment_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  ok INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS access_keys (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  scopes_json TEXT NOT NULL,
  rate_limit INTEGER NOT NULL DEFAULT 1000,
  expires_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS support_requests (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS kv_state (
  state_key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL UNIQUE,
  division TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  add_ons_json TEXT NOT NULL DEFAULT '{}',
  dunning_notices_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid',
  total_usd INTEGER NOT NULL,
  lines_json TEXT NOT NULL DEFAULT '[]',
  view_address TEXT NOT NULL,
  document_address TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS licence_state (
  deployment_id TEXT PRIMARY KEY,
  sequence INTEGER NOT NULL DEFAULT 0,
  suspended INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS tenant_usage (
  tenant_id TEXT PRIMARY KEY,
  transactions INTEGER NOT NULL DEFAULT 0,
  requests INTEGER NOT NULL DEFAULT 0,
  storage_mb INTEGER NOT NULL DEFAULT 0,
  seats INTEGER NOT NULL DEFAULT 1,
  validators INTEGER NOT NULL DEFAULT 3,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_nonces (
  nonce_key TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  authoriser TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_quotas (
  quota_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  throttled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  workspace_id TEXT,
  project_id TEXT,
  action TEXT NOT NULL,
  outcome TEXT NOT NULL,
  network_address TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS workspace_members (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1,
  UNIQUE(workspace_id, user_id)
);
CREATE TABLE IF NOT EXISTS deployment_records (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  collection TEXT NOT NULL,
  record_key TEXT NOT NULL,
  data_json TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhooks (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  target_url TEXT NOT NULL,
  events_json TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  webhook_id TEXT NOT NULL,
  deployment_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  ok INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS access_keys (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  scopes_json TEXT NOT NULL,
  rate_limit INTEGER NOT NULL DEFAULT 1000,
  expires_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS support_requests (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS kv_state (
  state_key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL UNIQUE,
  division TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  add_ons_json TEXT NOT NULL DEFAULT '{}',
  dunning_notices_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid',
  total_usd INTEGER NOT NULL,
  lines_json TEXT NOT NULL DEFAULT '[]',
  view_address TEXT NOT NULL,
  document_address TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS licence_state (
  deployment_id TEXT PRIMARY KEY,
  sequence INTEGER NOT NULL DEFAULT 0,
  suspended INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS tenant_usage (
  tenant_id TEXT PRIMARY KEY,
  transactions INTEGER NOT NULL DEFAULT 0,
  requests INTEGER NOT NULL DEFAULT 0,
  storage_mb INTEGER NOT NULL DEFAULT 0,
  seats INTEGER NOT NULL DEFAULT 1,
  validators INTEGER NOT NULL DEFAULT 3,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_nonces (
  nonce_key TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  authoriser TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS relayer_quotas (
  quota_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  throttled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS telemetry_samples (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  ok INTEGER NOT NULL,
  latency_ms INTEGER NOT NULL,
  error_rate_pct INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS telemetry_alerts (
  id TEXT PRIMARY KEY,
  deployment_id TEXT NOT NULL,
  severity TEXT NOT NULL,
  rule TEXT NOT NULL,
  message TEXT NOT NULL,
  raised_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS workspace_invites (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  accepted_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS workspace_roles (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  scopes_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS workspace_settings (
  workspace_id TEXT PRIMARY KEY,
  settings_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS project_drafts (
  project_id TEXT PRIMARY KEY,
  draft_json TEXT,
  logic_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS payment_methods (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  brand TEXT NOT NULL,
  last4 TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  row_version INTEGER NOT NULL DEFAULT 1
);
`;

function mapUser(r: Record<string, unknown>): UserRow {
  return {
    id: String(r.id),
    email: String(r.email),
    passwordHash: String(r.password_hash),
    name: String(r.name),
    company: r.company != null ? String(r.company) : null,
    role: r.role != null ? String(r.role) : null,
    totpSecret: String(r.totp_secret),
    totpEnabled: Boolean(r.totp_enabled),
    totpLastStep: Number(r.totp_last_step ?? 0),
    recoveryCodesJson: String(r.recovery_codes_json),
    failedAttempts: Number(r.failed_attempts ?? 0),
    lockedUntil: r.locked_until ? new Date(String(r.locked_until)).toISOString() : null,
    createdAt: new Date(String(r.created_at)).toISOString(),
    updatedAt: new Date(String(r.updated_at)).toISOString(),
    rowVersion: Number(r.row_version ?? 1),
  };
}

function mapSession(r: Record<string, unknown>): SessionRow {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    familyId: String(r.family_id),
    refreshTokenHash: String(r.refresh_token_hash),
    deviceHash: String(r.device_hash),
    networkGroup: String(r.network_group),
    rotationCount: Number(r.rotation_count ?? 0),
    expiresAt: new Date(String(r.expires_at)).toISOString(),
    revokedAt: r.revoked_at ? new Date(String(r.revoked_at)).toISOString() : null,
    createdAt: new Date(String(r.created_at)).toISOString(),
    updatedAt: new Date(String(r.updated_at)).toISOString(),
    rowVersion: Number(r.row_version ?? 1),
  };
}

function mapWorkspace(r: Record<string, unknown>): WorkspaceRow {
  return {
    id: String(r.id),
    ownerId: String(r.owner_id),
    name: String(r.name),
    slug: String(r.slug),
    division: String(r.division) as Division,
    tier: String(r.tier),
    state: String(r.state),
    createdAt: new Date(String(r.created_at)).toISOString(),
    updatedAt: new Date(String(r.updated_at)).toISOString(),
    rowVersion: Number(r.row_version ?? 1),
  };
}

function mapProject(r: Record<string, unknown>): ProjectRow {
  return {
    id: String(r.id),
    workspaceId: String(r.workspace_id),
    userId: String(r.user_id),
    division: String(r.division) as Division,
    name: String(r.name),
    slug: String(r.slug),
    description: String(r.description ?? ''),
    projectType: String(r.project_type) as 'dapp' | 'blockchain',
    status: String(r.status),
    blueprintJson: String(r.blueprint_json),
    blueprintHash: String(r.blueprint_hash),
    blueprintVersion: Number(r.blueprint_version ?? 1),
    buildStateJson: String(r.build_state_json),
    createdAt: new Date(String(r.created_at)).toISOString(),
    updatedAt: new Date(String(r.updated_at)).toISOString(),
    rowVersion: Number(r.row_version ?? 1),
  };
}

function mapCheckpoint(r: Record<string, unknown>): CheckpointRow {
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    contentAddress: String(r.content_address),
    blueprintJson: String(r.blueprint_json),
    patchJson: String(r.patch_json),
    cause: String(r.cause),
    authorId: String(r.author_id),
    authorKind: String(r.author_kind) as 'user' | 'cerulea_ai',
    label: String(r.label),
    createdAt: new Date(String(r.created_at)).toISOString(),
    updatedAt: new Date(String(r.updated_at)).toISOString(),
    rowVersion: Number(r.row_version ?? 1),
  };
}

function mapDeployment(r: Record<string, unknown>): DeploymentRow {
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    workspaceId: String(r.workspace_id),
    actorId: String(r.actor_id),
    blueprintHash: String(r.blueprint_hash),
    manifestJson: String(r.manifest_json),
    target: String(r.target),
    status: String(r.status),
    stagesJson: String(r.stages_json),
    liveAddress: r.live_address != null ? String(r.live_address) : null,
    durationMs: r.duration_ms != null ? Number(r.duration_ms) : null,
    createdAt: new Date(String(r.created_at)).toISOString(),
    updatedAt: new Date(String(r.updated_at)).toISOString(),
    rowVersion: Number(r.row_version ?? 1),
  };
}

function mapAudit(r: Record<string, unknown>): AuditEventRow {
  return {
    id: String(r.id),
    actorId: r.actor_id != null ? String(r.actor_id) : null,
    workspaceId: r.workspace_id != null ? String(r.workspace_id) : null,
    projectId: r.project_id != null ? String(r.project_id) : null,
    action: String(r.action),
    outcome: String(r.outcome) as 'success' | 'refused' | 'failed',
    networkAddress: String(r.network_address),
    detailsJson: String(r.details_json),
    createdAt: new Date(String(r.created_at)).toISOString(),
    updatedAt: new Date(String(r.updated_at)).toISOString(),
    rowVersion: Number(r.row_version ?? 1),
  };
}

export class PgApisStore implements ApisStore {
  readonly backend = 'postgres' as const;
  private pool: Pool;
  private orm: ReturnType<typeof drizzle<typeof pgSchema>>;

  constructor(databaseUrl: string) {
    this.pool = new Pool({ connectionString: databaseUrl });
    this.orm = drizzle(this.pool, { schema: pgSchema });
  }

  async init(): Promise<void> {
    await this.pool.query(PG_DDL);
  }

  async ping(): Promise<boolean> {
    const res = await this.pool.query('SELECT 1 AS ok');
    return res.rows.length > 0;
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async findUserByEmail(email: string): Promise<UserRow | null> {
    const rows = await this.orm.select().from(pgSchema.users).where(eq(pgSchema.users.email, email.toLowerCase())).limit(1);
    const r = rows[0];
    return r ? { ...r, lockedUntil: r.lockedUntil ? r.lockedUntil.toISOString() : null, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() } : null;
  }

  async findUserById(id: string): Promise<UserRow | null> {
    const rows = await this.orm.select().from(pgSchema.users).where(eq(pgSchema.users.id, id)).limit(1);
    const r = rows[0];
    return r ? { ...r, lockedUntil: r.lockedUntil ? r.lockedUntil.toISOString() : null, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() } : null;
  }

  async createUser(user: Omit<UserRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<UserRow> {
    const rows = await this.orm
      .insert(pgSchema.users)
      .values({ ...user, email: user.email.toLowerCase(), lockedUntil: user.lockedUntil ? new Date(user.lockedUntil) : null })
      .returning();
    const r = rows[0];
    return { ...r, lockedUntil: r.lockedUntil ? r.lockedUntil.toISOString() : null, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() };
  }

  async activateUserTotp(userId: string, step: number): Promise<void> {
    await this.orm
      .update(pgSchema.users)
      .set({ totpEnabled: true, totpLastStep: step, updatedAt: new Date(), rowVersion: sql`${pgSchema.users.rowVersion} + 1` })
      .where(eq(pgSchema.users.id, userId));
  }

  async recordFailedLogin(userId: string, maxAttempts: number, lockMinutes: number): Promise<void> {
    await this.orm
      .update(pgSchema.users)
      .set({
        failedAttempts: sql`${pgSchema.users.failedAttempts} + 1`,
        lockedUntil: sql`CASE WHEN ${pgSchema.users.failedAttempts} + 1 >= ${maxAttempts} THEN NOW() + (${lockMinutes} || ' minutes')::INTERVAL ELSE ${pgSchema.users.lockedUntil} END`,
        updatedAt: new Date(),
        rowVersion: sql`${pgSchema.users.rowVersion} + 1`,
      })
      .where(eq(pgSchema.users.id, userId));
  }

  async resetFailedLogin(userId: string, step?: number): Promise<void> {
    await this.orm
      .update(pgSchema.users)
      .set({
        failedAttempts: 0,
        lockedUntil: null,
        ...(step !== undefined ? { totpLastStep: step } : {}),
        updatedAt: new Date(),
        rowVersion: sql`${pgSchema.users.rowVersion} + 1`,
      })
      .where(eq(pgSchema.users.id, userId));
  }

  async updateUserProfile(userId: string, patch: { name?: string; company?: string | null; role?: string | null }): Promise<UserRow | null> {
    const rows = await this.orm
      .update(pgSchema.users)
      .set({
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.company !== undefined ? { company: patch.company } : {}),
        ...(patch.role !== undefined ? { role: patch.role } : {}),
        updatedAt: new Date(),
        rowVersion: sql`${pgSchema.users.rowVersion} + 1`,
      })
      .where(eq(pgSchema.users.id, userId))
      .returning();
    const r = rows[0];
    return r ? { ...r, lockedUntil: r.lockedUntil ? r.lockedUntil.toISOString() : null, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() } : null;
  }

  async updateUserPassword(userId: string, newPasswordHash: string): Promise<void> {
    await this.orm
      .update(pgSchema.users)
      .set({ passwordHash: newPasswordHash, updatedAt: new Date(), rowVersion: sql`${pgSchema.users.rowVersion} + 1` })
      .where(eq(pgSchema.users.id, userId));
  }

  async deleteUser(userId: string): Promise<void> {
    await this.orm.delete(pgSchema.sessions).where(eq(pgSchema.sessions.userId, userId));
    await this.orm.delete(pgSchema.users).where(eq(pgSchema.users.id, userId));
  }

  async createSession(s: Omit<SessionRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<SessionRow> {
    const rows = await this.orm
      .insert(pgSchema.sessions)
      .values({ ...s, expiresAt: new Date(s.expiresAt), revokedAt: s.revokedAt ? new Date(s.revokedAt) : null })
      .returning();
    const r = rows[0];
    return { ...r, expiresAt: r.expiresAt.toISOString(), revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() };
  }

  async findSessionById(id: string): Promise<SessionRow | null> {
    const rows = await this.orm.select().from(pgSchema.sessions).where(eq(pgSchema.sessions.id, id)).limit(1);
    const r = rows[0];
    return r ? { ...r, expiresAt: r.expiresAt.toISOString(), revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() } : null;
  }

  async findSessionByRefreshHash(hash: string): Promise<SessionRow | null> {
    const rows = await this.orm.select().from(pgSchema.sessions).where(eq(pgSchema.sessions.refreshTokenHash, hash)).limit(1);
    const r = rows[0];
    return r ? { ...r, expiresAt: r.expiresAt.toISOString(), revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() } : null;
  }

  async listUserSessions(userId: string): Promise<SessionRow[]> {
    const rows = await this.orm
      .select()
      .from(pgSchema.sessions)
      .where(and(eq(pgSchema.sessions.userId, userId), isNull(pgSchema.sessions.revokedAt)))
      .orderBy(desc(pgSchema.sessions.createdAt));
    return rows.map((r) => ({ ...r, expiresAt: r.expiresAt.toISOString(), revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() }));
  }

  async rotateSession(sessionId: string, newRefreshHash: string, newExpiresAt: string): Promise<SessionRow | null> {
    const rows = await this.orm
      .update(pgSchema.sessions)
      .set({
        refreshTokenHash: newRefreshHash,
        expiresAt: new Date(newExpiresAt),
        rotationCount: sql`${pgSchema.sessions.rotationCount} + 1`,
        updatedAt: new Date(),
        rowVersion: sql`${pgSchema.sessions.rowVersion} + 1`,
      })
      .where(and(eq(pgSchema.sessions.id, sessionId), isNull(pgSchema.sessions.revokedAt)))
      .returning();
    const r = rows[0];
    return r ? { ...r, expiresAt: r.expiresAt.toISOString(), revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() } : null;
  }

  async revokeSession(sessionId: string): Promise<void> {
    await this.orm
      .update(pgSchema.sessions)
      .set({ revokedAt: new Date(), updatedAt: new Date(), rowVersion: sql`${pgSchema.sessions.rowVersion} + 1` })
      .where(eq(pgSchema.sessions.id, sessionId));
  }

  async revokeAllUserSessions(userId: string): Promise<void> {
    await this.orm
      .update(pgSchema.sessions)
      .set({ revokedAt: new Date(), updatedAt: new Date(), rowVersion: sql`${pgSchema.sessions.rowVersion} + 1` })
      .where(and(eq(pgSchema.sessions.userId, userId), isNull(pgSchema.sessions.revokedAt)));
  }

  async listWorkspacesForUser(userId: string, division?: Division): Promise<WorkspaceRow[]> {
    const rows = division
      ? await this.orm.select().from(pgSchema.workspaces).where(and(eq(pgSchema.workspaces.ownerId, userId), eq(pgSchema.workspaces.division, division))).orderBy(asc(pgSchema.workspaces.createdAt))
      : await this.orm.select().from(pgSchema.workspaces).where(eq(pgSchema.workspaces.ownerId, userId)).orderBy(asc(pgSchema.workspaces.createdAt));
    return rows.map((r) => ({ ...r, division: r.division as Division, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() }));
  }

  async findWorkspaceById(id: string): Promise<WorkspaceRow | null> {
    const rows = await this.orm.select().from(pgSchema.workspaces).where(eq(pgSchema.workspaces.id, id)).limit(1);
    const r = rows[0];
    return r ? { ...r, division: r.division as Division, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() } : null;
  }

  async findWorkspaceForDivision(ownerId: string, division: Division): Promise<WorkspaceRow | null> {
    const rows = await this.orm.select().from(pgSchema.workspaces).where(and(eq(pgSchema.workspaces.ownerId, ownerId), eq(pgSchema.workspaces.division, division))).limit(1);
    const r = rows[0];
    return r ? { ...r, division: r.division as Division, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() } : null;
  }

  async createWorkspace(ws: Omit<WorkspaceRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<WorkspaceRow> {
    const rows = await this.orm.insert(pgSchema.workspaces).values(ws).returning();
    const r = rows[0];
    return { ...r, division: r.division as Division, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() };
  }

  async listProjectsForUser(userId: string, division?: Division): Promise<ProjectRow[]> {
    const rows = division
      ? await this.orm.select().from(pgSchema.projects).where(and(eq(pgSchema.projects.userId, userId), eq(pgSchema.projects.division, division))).orderBy(desc(pgSchema.projects.updatedAt))
      : await this.orm.select().from(pgSchema.projects).where(eq(pgSchema.projects.userId, userId)).orderBy(desc(pgSchema.projects.updatedAt));
    return rows.map((r) => ({ ...r, division: r.division as Division, projectType: r.projectType as 'dapp' | 'blockchain', createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() }));
  }

  async findProjectById(id: string): Promise<ProjectRow | null> {
    const rows = await this.orm.select().from(pgSchema.projects).where(eq(pgSchema.projects.id, id)).limit(1);
    const r = rows[0];
    return r ? { ...r, division: r.division as Division, projectType: r.projectType as 'dapp' | 'blockchain', createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() } : null;
  }

  async createProject(p: Omit<ProjectRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<ProjectRow> {
    const rows = await this.orm.insert(pgSchema.projects).values(p).returning();
    const r = rows[0];
    return { ...r, division: r.division as Division, projectType: r.projectType as 'dapp' | 'blockchain', createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() };
  }

  async updateProjectBlueprint(
    projectId: string,
    expectedVersion: number,
    blueprintJson: string,
    blueprintHash: string
  ): Promise<{ updated: boolean; currentVersion: number; project: ProjectRow | null }> {
    const rows = await this.orm
      .update(pgSchema.projects)
      .set({ blueprintJson, blueprintHash, blueprintVersion: sql`${pgSchema.projects.blueprintVersion} + 1`, updatedAt: new Date(), rowVersion: sql`${pgSchema.projects.rowVersion} + 1` })
      .where(and(eq(pgSchema.projects.id, projectId), eq(pgSchema.projects.blueprintVersion, expectedVersion)))
      .returning();
    if (rows[0]) {
      const r = rows[0];
      const p: ProjectRow = { ...r, division: r.division as Division, projectType: r.projectType as 'dapp' | 'blockchain', createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() };
      return { updated: true, currentVersion: p.blueprintVersion, project: p };
    }
    const current = await this.findProjectById(projectId);
    return { updated: false, currentVersion: current?.blueprintVersion ?? 0, project: current };
  }

  async updateProjectBuildState(projectId: string, buildStateJson: string, status?: string): Promise<ProjectRow | null> {
    const rows = await this.orm
      .update(pgSchema.projects)
      .set({ buildStateJson, ...(status !== undefined ? { status } : {}), updatedAt: new Date(), rowVersion: sql`${pgSchema.projects.rowVersion} + 1` })
      .where(eq(pgSchema.projects.id, projectId))
      .returning();
    const r = rows[0];
    return r ? { ...r, division: r.division as Division, projectType: r.projectType as 'dapp' | 'blockchain', createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() } : null;
  }

  async listCheckpoints(projectId: string): Promise<CheckpointRow[]> {
    const rows = await this.orm.select().from(pgSchema.checkpoints).where(eq(pgSchema.checkpoints.projectId, projectId)).orderBy(desc(pgSchema.checkpoints.createdAt));
    return rows.map((r) => ({ ...r, authorKind: r.authorKind as 'user' | 'cerulea_ai', createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() }));
  }

  async findCheckpointById(id: string): Promise<CheckpointRow | null> {
    const rows = await this.orm.select().from(pgSchema.checkpoints).where(eq(pgSchema.checkpoints.id, id)).limit(1);
    const r = rows[0];
    return r ? { ...r, authorKind: r.authorKind as 'user' | 'cerulea_ai', createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() } : null;
  }

  async createCheckpoint(cp: Omit<CheckpointRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<CheckpointRow> {
    const rows = await this.orm.insert(pgSchema.checkpoints).values(cp).returning();
    const r = rows[0];
    return { ...r, authorKind: r.authorKind as 'user' | 'cerulea_ai', createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() };
  }

  async renameCheckpoint(id: string, label: string): Promise<CheckpointRow | null> {
    const rows = await this.orm
      .update(pgSchema.checkpoints)
      .set({ label, updatedAt: new Date(), rowVersion: sql`${pgSchema.checkpoints.rowVersion} + 1` })
      .where(eq(pgSchema.checkpoints.id, id))
      .returning();
    const r = rows[0];
    return r ? { ...r, authorKind: r.authorKind as 'user' | 'cerulea_ai', createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() } : null;
  }

  async listDeployments(projectId?: string): Promise<DeploymentRow[]> {
    const rows = projectId
      ? await this.orm.select().from(pgSchema.deployments).where(eq(pgSchema.deployments.projectId, projectId)).orderBy(desc(pgSchema.deployments.createdAt))
      : await this.orm.select().from(pgSchema.deployments).orderBy(desc(pgSchema.deployments.createdAt));
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() }));
  }

  async findDeploymentById(id: string): Promise<DeploymentRow | null> {
    const rows = await this.orm.select().from(pgSchema.deployments).where(eq(pgSchema.deployments.id, id)).limit(1);
    const r = rows[0];
    return r ? { ...r, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() } : null;
  }

  async createDeployment(dep: Omit<DeploymentRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<DeploymentRow> {
    const rows = await this.orm.insert(pgSchema.deployments).values(dep).returning();
    const r = rows[0];
    return { ...r, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() };
  }

  async updateDeployment(
    id: string,
    patch: { status: string; stagesJson: string; liveAddress?: string | null; durationMs?: number | null }
  ): Promise<DeploymentRow | null> {
    const rows = await this.orm
      .update(pgSchema.deployments)
      .set({
        status: patch.status,
        stagesJson: patch.stagesJson,
        ...(patch.liveAddress !== undefined ? { liveAddress: patch.liveAddress } : {}),
        ...(patch.durationMs !== undefined ? { durationMs: patch.durationMs } : {}),
        updatedAt: new Date(),
        rowVersion: sql`${pgSchema.deployments.rowVersion} + 1`,
      })
      .where(eq(pgSchema.deployments.id, id))
      .returning();
    const r = rows[0];
    return r ? { ...r, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() } : null;
  }

  async writeAuditEvent(ev: Omit<AuditEventRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<AuditEventRow> {
    const rows = await this.orm.insert(pgSchema.auditEvents).values(ev).returning();
    const r = rows[0];
    return { ...r, outcome: r.outcome as 'success' | 'refused' | 'failed', createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() };
  }

  async listAuditEvents(limit = 100): Promise<AuditEventRow[]> {
    const rows = await this.orm.select().from(pgSchema.auditEvents).orderBy(desc(pgSchema.auditEvents.createdAt)).limit(limit);
    return rows.map((r) => ({ ...r, outcome: r.outcome as 'success' | 'refused' | 'failed', createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() }));
  }

  async upsertWorkspaceMember(m: { id: string; workspaceId: string; userId: string; role: string }): Promise<void> {
    await this.orm
      .insert(pgSchema.workspaceMembers)
      .values(m)
      .onConflictDoUpdate({
        target: [pgSchema.workspaceMembers.workspaceId, pgSchema.workspaceMembers.userId],
        set: { role: m.role, updatedAt: new Date(), rowVersion: sql`${pgSchema.workspaceMembers.rowVersion} + 1` },
      });
  }
  async listWorkspaceMembers(workspaceId: string) {
    const rows = await this.orm.select().from(pgSchema.workspaceMembers).where(eq(pgSchema.workspaceMembers.workspaceId, workspaceId));
    return rows.map((r) => ({ id: r.id, workspaceId: r.workspaceId, userId: r.userId, role: r.role, createdAt: r.createdAt.toISOString() }));
  }
  async getWorkspaceMemberRole(workspaceId: string, userId: string): Promise<string | null> {
    const rows = await this.orm.select({ role: pgSchema.workspaceMembers.role }).from(pgSchema.workspaceMembers).where(and(eq(pgSchema.workspaceMembers.workspaceId, workspaceId), eq(pgSchema.workspaceMembers.userId, userId))).limit(1);
    return rows[0] ? rows[0].role : null;
  }
  async removeWorkspaceMember(workspaceId: string, userId: string): Promise<void> {
    await this.orm.delete(pgSchema.workspaceMembers).where(and(eq(pgSchema.workspaceMembers.workspaceId, workspaceId), eq(pgSchema.workspaceMembers.userId, userId)));
  }
  async transferWorkspaceOwnership(workspaceId: string, newOwnerId: string): Promise<WorkspaceRow | null> {
    const rows = await this.orm
      .update(pgSchema.workspaces)
      .set({ ownerId: newOwnerId, updatedAt: new Date(), rowVersion: sql`${pgSchema.workspaces.rowVersion} + 1` })
      .where(eq(pgSchema.workspaces.id, workspaceId))
      .returning();
    const r = rows[0];
    return r ? { ...r, division: r.division as Division, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() } : null;
  }
  async deleteWorkspace(workspaceId: string): Promise<void> {
    await this.orm.delete(pgSchema.workspaceMembers).where(eq(pgSchema.workspaceMembers.workspaceId, workspaceId));
    await this.orm.delete(pgSchema.workspaces).where(eq(pgSchema.workspaces.id, workspaceId));
  }
  async insertDeploymentRecord(rec: { id: string; deploymentId: string; collection: string; recordKey: string; dataJson: string; actorId: string }): Promise<void> {
    await this.orm.insert(pgSchema.deploymentRecords).values(rec);
  }
  async listDeploymentRecords(deploymentId: string, collection?: string, limit = 50, offset = 0) {
    const rows = collection
      ? await this.orm.select().from(pgSchema.deploymentRecords).where(and(eq(pgSchema.deploymentRecords.deploymentId, deploymentId), eq(pgSchema.deploymentRecords.collection, collection))).orderBy(desc(pgSchema.deploymentRecords.createdAt)).limit(limit).offset(offset)
      : await this.orm.select().from(pgSchema.deploymentRecords).where(eq(pgSchema.deploymentRecords.deploymentId, deploymentId)).orderBy(desc(pgSchema.deploymentRecords.createdAt)).limit(limit).offset(offset);
    return rows.map((r) => ({ id: r.id, deploymentId: r.deploymentId, collection: r.collection, recordKey: r.recordKey, dataJson: r.dataJson, actorId: r.actorId, createdAt: r.createdAt.toISOString() }));
  }
  async createWebhook(wh: { id: string; deploymentId: string; targetUrl: string; eventsJson: string; secretHash: string }): Promise<void> {
    await this.orm.insert(pgSchema.webhooks).values(wh);
  }
  async listWebhooks(deploymentId: string) {
    const rows = await this.orm.select().from(pgSchema.webhooks).where(eq(pgSchema.webhooks.deploymentId, deploymentId));
    return rows.map((r) => ({ id: r.id, deploymentId: r.deploymentId, targetUrl: r.targetUrl, eventsJson: r.eventsJson, createdAt: r.createdAt.toISOString() }));
  }
  async recordWebhookDelivery(del: { id: string; webhookId: string; deploymentId: string; eventType: string; statusCode: number; ok: boolean }): Promise<void> {
    await this.orm.insert(pgSchema.webhookDeliveries).values(del);
  }
  async listWebhookDeliveries(deploymentId: string) {
    const rows = await this.orm.select().from(pgSchema.webhookDeliveries).where(eq(pgSchema.webhookDeliveries.deploymentId, deploymentId)).orderBy(desc(pgSchema.webhookDeliveries.createdAt)).limit(100);
    return rows.map((r) => ({ id: r.id, webhookId: r.webhookId, eventType: r.eventType, statusCode: r.statusCode, ok: r.ok, createdAt: r.createdAt.toISOString() }));
  }
  async createAccessKey(k: { id: string; workspaceId: string; name: string; keyHash: string; prefix: string; scopesJson: string; rateLimit: number; expiresAt: string | null }): Promise<void> {
    await this.orm.insert(pgSchema.accessKeys).values({ ...k, expiresAt: k.expiresAt ? new Date(k.expiresAt) : null });
  }
  async listAccessKeys(workspaceId: string) {
    const rows = await this.orm.select().from(pgSchema.accessKeys).where(eq(pgSchema.accessKeys.workspaceId, workspaceId)).orderBy(desc(pgSchema.accessKeys.createdAt));
    return rows.map((r) => ({ id: r.id, workspaceId: r.workspaceId, name: r.name, prefix: r.prefix, scopesJson: r.scopesJson, rateLimit: r.rateLimit, expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null, revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null, createdAt: r.createdAt.toISOString() }));
  }
  async findAccessKeyByHash(keyHash: string) {
    const rows = await this.orm.select().from(pgSchema.accessKeys).where(eq(pgSchema.accessKeys.keyHash, keyHash)).limit(1);
    const r = rows[0];
    return r ? { id: r.id, workspaceId: r.workspaceId, scopesJson: r.scopesJson, rateLimit: r.rateLimit, expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null, revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null } : null;
  }
  async revokeAccessKey(id: string, workspaceId: string): Promise<void> {
    await this.orm
      .update(pgSchema.accessKeys)
      .set({ revokedAt: new Date(), updatedAt: new Date(), rowVersion: sql`${pgSchema.accessKeys.rowVersion} + 1` })
      .where(and(eq(pgSchema.accessKeys.id, id), eq(pgSchema.accessKeys.workspaceId, workspaceId)));
  }
  async createSupportRequest(s: { id: string; workspaceId: string; actorId: string; subject: string; details: string }): Promise<void> {
    await this.orm.insert(pgSchema.supportRequests).values(s);
  }
  async listSupportRequests(workspaceId?: string) {
    const rows = workspaceId
      ? await this.orm.select().from(pgSchema.supportRequests).where(eq(pgSchema.supportRequests.workspaceId, workspaceId)).orderBy(desc(pgSchema.supportRequests.createdAt))
      : await this.orm.select().from(pgSchema.supportRequests).orderBy(desc(pgSchema.supportRequests.createdAt)).limit(100);
    return rows.map((r) => ({ id: r.id, workspaceId: r.workspaceId, actorId: r.actorId, subject: r.subject, details: r.details, status: r.status, createdAt: r.createdAt.toISOString() }));
  }
  async closeSupportRequest(id: string): Promise<void> {
    await this.orm
      .update(pgSchema.supportRequests)
      .set({ status: 'closed', updatedAt: new Date(), rowVersion: sql`${pgSchema.supportRequests.rowVersion} + 1` })
      .where(eq(pgSchema.supportRequests.id, id));
  }
  async listAllUsers() {
    const rows = await this.orm.select().from(pgSchema.users).orderBy(desc(pgSchema.users.createdAt)).limit(200);
    return rows.map((r) => ({ id: r.id, email: r.email, name: r.name, totpEnabled: r.totpEnabled, createdAt: r.createdAt.toISOString() }));
  }
  async listAllProjects() {
    const rows = await this.orm.select().from(pgSchema.projects).orderBy(desc(pgSchema.projects.createdAt)).limit(200);
    return rows.map((r) => ({ id: r.id, workspaceId: r.workspaceId, name: r.name, division: r.division, projectType: r.projectType, status: r.status, blueprintVersion: r.blueprintVersion, createdAt: r.createdAt.toISOString() }));
  }
  async getStateJson<T>(key: string): Promise<T | null> {
    const rows = await this.orm.select({ valueJson: pgSchema.kvState.valueJson }).from(pgSchema.kvState).where(eq(pgSchema.kvState.key, key)).limit(1);
    return rows[0] ? (JSON.parse(rows[0].valueJson) as T) : null;
  }
  async setStateJson(key: string, value: unknown): Promise<void> {
    const valueJson = JSON.stringify(value);
    await this.orm
      .insert(pgSchema.kvState)
      .values({ key, valueJson })
      .onConflictDoUpdate({
        target: pgSchema.kvState.key,
        set: { valueJson, updatedAt: new Date(), rowVersion: sql`${pgSchema.kvState.rowVersion} + 1` },
      });
  }
  async deleteStateKey(key: string): Promise<void> {
    await this.orm.delete(pgSchema.kvState).where(eq(pgSchema.kvState.key, key));
  }
  async upsertSubscription(s: { id: string; workspaceId: string; division: string; tierId: string; status: string; cancelAtPeriodEnd: boolean; addOnsJson: string; dunningNoticesJson: string }): Promise<void> {
    await this.orm
      .insert(pgSchema.subscriptions)
      .values({
        id: s.id,
        workspaceId: s.workspaceId,
        division: s.division,
        tierId: s.tierId,
        status: s.status,
        cancelAtPeriodEnd: s.cancelAtPeriodEnd,
        addOnsJson: s.addOnsJson,
        dunningNoticesJson: s.dunningNoticesJson,
      })
      .onConflictDoUpdate({
        target: pgSchema.subscriptions.workspaceId,
        set: {
          tierId: s.tierId,
          status: s.status,
          cancelAtPeriodEnd: s.cancelAtPeriodEnd,
          addOnsJson: s.addOnsJson,
          dunningNoticesJson: s.dunningNoticesJson,
          updatedAt: new Date(),
          rowVersion: sql`${pgSchema.subscriptions.rowVersion} + 1`,
        },
      });
  }
  async getSubscription(workspaceId: string) {
    const rows = await this.orm
      .select()
      .from(pgSchema.subscriptions)
      .where(eq(pgSchema.subscriptions.workspaceId, workspaceId))
      .limit(1);
    const r = rows[0];
    return r
      ? {
          id: r.id,
          workspaceId: r.workspaceId,
          division: r.division,
          tierId: r.tierId,
          status: r.status,
          cancelAtPeriodEnd: r.cancelAtPeriodEnd,
          addOnsJson: r.addOnsJson,
          dunningNoticesJson: r.dunningNoticesJson,
          updatedAt: r.updatedAt.toISOString(),
        }
      : null;
  }
  async insertInvoice(inv: { id: string; workspaceId: string; tierId: string; status: string; totalUsd: number; linesJson: string; viewAddress: string; documentAddress: string }): Promise<void> {
    await this.orm.insert(pgSchema.invoices).values({
      id: inv.id,
      workspaceId: inv.workspaceId,
      tierId: inv.tierId,
      status: inv.status,
      totalUsd: inv.totalUsd,
      linesJson: inv.linesJson,
      viewAddress: inv.viewAddress,
      documentAddress: inv.documentAddress,
    });
  }
  async listInvoices(workspaceId: string) {
    const rows = await this.orm
      .select()
      .from(pgSchema.invoices)
      .where(eq(pgSchema.invoices.workspaceId, workspaceId))
      .orderBy(desc(pgSchema.invoices.createdAt));
    return rows.map((r) => ({
      id: r.id,
      workspaceId: r.workspaceId,
      tierId: r.tierId,
      status: r.status,
      totalUsd: r.totalUsd,
      linesJson: r.linesJson,
      viewAddress: r.viewAddress,
      documentAddress: r.documentAddress,
      createdAt: r.createdAt.toISOString(),
    }));
  }
  async incrementLicenceSequence(deploymentId: string): Promise<number> {
    const rows = await this.orm
      .insert(pgSchema.licenceState)
      .values({ deploymentId, sequence: 1, suspended: false })
      .onConflictDoUpdate({
        target: pgSchema.licenceState.deploymentId,
        set: {
          sequence: sql`${pgSchema.licenceState.sequence} + 1`,
          updatedAt: new Date(),
          rowVersion: sql`${pgSchema.licenceState.rowVersion} + 1`,
        },
      })
      .returning({ sequence: pgSchema.licenceState.sequence });
    return rows[0].sequence;
  }
  async setDeploymentSuspended(deploymentId: string, suspended: boolean): Promise<void> {
    await this.orm
      .insert(pgSchema.licenceState)
      .values({ deploymentId, sequence: 0, suspended })
      .onConflictDoUpdate({
        target: pgSchema.licenceState.deploymentId,
        set: {
          suspended,
          updatedAt: new Date(),
          rowVersion: sql`${pgSchema.licenceState.rowVersion} + 1`,
        },
      });
  }
  async isDeploymentSuspended(deploymentId: string): Promise<boolean> {
    const rows = await this.orm
      .select({ suspended: pgSchema.licenceState.suspended })
      .from(pgSchema.licenceState)
      .where(eq(pgSchema.licenceState.deploymentId, deploymentId))
      .limit(1);
    return rows[0] ? rows[0].suspended : false;
  }
  async recordTenantUsage(tenantId: string, delta: Partial<{ transactions: number; requests: number; storageMb: number; seats: number; validators: number }>) {
    const cur = await this.getTenantUsage(tenantId);
    const next = {
      transactions: cur.transactions + (delta.transactions ?? 0),
      requests: cur.requests + (delta.requests ?? 0),
      storageMb: delta.storageMb ?? cur.storageMb,
      seats: delta.seats ?? cur.seats,
      validators: delta.validators ?? cur.validators,
    };
    await this.orm
      .insert(pgSchema.tenantUsage)
      .values({
        tenantId,
        transactions: next.transactions,
        requests: next.requests,
        storageMb: next.storageMb,
        seats: next.seats,
        validators: next.validators,
      })
      .onConflictDoUpdate({
        target: pgSchema.tenantUsage.tenantId,
        set: {
          transactions: next.transactions,
          requests: next.requests,
          storageMb: next.storageMb,
          seats: next.seats,
          validators: next.validators,
          updatedAt: new Date(),
          rowVersion: sql`${pgSchema.tenantUsage.rowVersion} + 1`,
        },
      });
    return next;
  }
  async getTenantUsage(tenantId: string) {
    const rows = await this.orm
      .select()
      .from(pgSchema.tenantUsage)
      .where(eq(pgSchema.tenantUsage.tenantId, tenantId))
      .limit(1);
    const r = rows[0];
    return r
      ? {
          transactions: r.transactions,
          requests: r.requests,
          storageMb: r.storageMb,
          seats: r.seats,
          validators: r.validators,
        }
      : { transactions: 0, requests: 0, storageMb: 0, seats: 1, validators: 3 };
  }
  async claimRelayerNonce(nonceKey: string, deploymentId: string, authoriser: string): Promise<boolean> {
    const rows = await this.orm
      .insert(pgSchema.relayerNonces)
      .values({ nonceKey, deploymentId, authoriser })
      .onConflictDoNothing({ target: pgSchema.relayerNonces.nonceKey })
      .returning({ nonceKey: pgSchema.relayerNonces.nonceKey });
    return rows.length > 0;
  }
  async getRelayerCount(quotaKey: string): Promise<number> {
    const rows = await this.orm
      .select({ count: pgSchema.relayerQuotas.count })
      .from(pgSchema.relayerQuotas)
      .where(eq(pgSchema.relayerQuotas.quotaKey, quotaKey))
      .limit(1);
    return rows[0] ? rows[0].count : 0;
  }
  async incrementRelayerCount(quotaKey: string): Promise<number> {
    const rows = await this.orm
      .insert(pgSchema.relayerQuotas)
      .values({ quotaKey, count: 1, throttled: false })
      .onConflictDoUpdate({
        target: pgSchema.relayerQuotas.quotaKey,
        set: {
          count: sql`${pgSchema.relayerQuotas.count} + 1`,
          updatedAt: new Date(),
          rowVersion: sql`${pgSchema.relayerQuotas.rowVersion} + 1`,
        },
      })
      .returning({ count: pgSchema.relayerQuotas.count });
    return rows[0].count;
  }
  async setRelayerThrottled(quotaKey: string, throttled: boolean): Promise<void> {
    await this.orm
      .insert(pgSchema.relayerQuotas)
      .values({ quotaKey, count: 0, throttled })
      .onConflictDoUpdate({
        target: pgSchema.relayerQuotas.quotaKey,
        set: {
          throttled,
          updatedAt: new Date(),
          rowVersion: sql`${pgSchema.relayerQuotas.rowVersion} + 1`,
        },
      });
  }
  async isRelayerThrottled(quotaKey: string): Promise<boolean> {
    const rows = await this.orm
      .select({ throttled: pgSchema.relayerQuotas.throttled })
      .from(pgSchema.relayerQuotas)
      .where(eq(pgSchema.relayerQuotas.quotaKey, quotaKey))
      .limit(1);
    return rows[0] ? rows[0].throttled : false;
  }

  async insertTelemetrySample(sample: { id: string; deploymentId: string; recordedAt: string; ok: boolean; latencyMs: number; errorRatePct: number }): Promise<void> {
    await this.orm.insert(pgSchema.telemetrySamples).values(sample);
  }
  async listTelemetrySamples(deploymentId: string, limit = 200) {
    const rows = await this.orm
      .select()
      .from(pgSchema.telemetrySamples)
      .where(eq(pgSchema.telemetrySamples.deploymentId, deploymentId))
      .orderBy(desc(pgSchema.telemetrySamples.recordedAt))
      .limit(limit);
    return rows.map((r) => ({ deploymentId: r.deploymentId, recordedAt: r.recordedAt, ok: r.ok, latencyMs: r.latencyMs, errorRatePct: r.errorRatePct }));
  }
  async insertTelemetryAlert(alert: { id: string; deploymentId: string; severity: 'warning' | 'critical'; rule: string; message: string; raisedAt: string }): Promise<void> {
    await this.orm.insert(pgSchema.telemetryAlerts).values(alert);
  }
  async listTelemetryAlerts(deploymentId?: string, limit = 500) {
    const base = this.orm.select().from(pgSchema.telemetryAlerts);
    const rows = deploymentId
      ? await base.where(eq(pgSchema.telemetryAlerts.deploymentId, deploymentId)).orderBy(desc(pgSchema.telemetryAlerts.raisedAt)).limit(limit)
      : await base.orderBy(desc(pgSchema.telemetryAlerts.raisedAt)).limit(limit);
    return rows.map((r) => ({ id: r.id, deploymentId: r.deploymentId, severity: r.severity as 'warning' | 'critical', rule: r.rule, message: r.message, raisedAt: r.raisedAt }));
  }

  async createWorkspaceInvite(inv: { id: string; workspaceId: string; email: string; role: string }): Promise<void> {
    await this.orm.insert(pgSchema.workspaceInvites).values({ ...inv, status: 'pending' });
  }
  async listWorkspaceInvites(workspaceId: string) {
    const rows = await this.orm.select().from(pgSchema.workspaceInvites).where(eq(pgSchema.workspaceInvites.workspaceId, workspaceId));
    return rows.map((r) => ({ id: r.id, email: r.email, role: r.role, status: r.status, acceptedBy: r.acceptedBy }));
  }
  async acceptWorkspaceInvite(workspaceId: string, inviteId: string, userId: string): Promise<void> {
    await this.orm
      .update(pgSchema.workspaceInvites)
      .set({ status: 'accepted', acceptedBy: userId, updatedAt: new Date() })
      .where(and(eq(pgSchema.workspaceInvites.workspaceId, workspaceId), eq(pgSchema.workspaceInvites.id, inviteId)));
  }
  async deleteWorkspaceInvite(workspaceId: string, inviteId: string): Promise<void> {
    await this.orm.delete(pgSchema.workspaceInvites).where(and(eq(pgSchema.workspaceInvites.workspaceId, workspaceId), eq(pgSchema.workspaceInvites.id, inviteId)));
  }

  async createWorkspaceRole(role: { id: string; workspaceId: string; name: string; scopes: string[] }): Promise<void> {
    await this.orm.insert(pgSchema.workspaceRoles).values({ id: role.id, workspaceId: role.workspaceId, name: role.name, scopesJson: JSON.stringify(role.scopes) });
  }
  async listWorkspaceRoles(workspaceId: string) {
    const rows = await this.orm.select().from(pgSchema.workspaceRoles).where(eq(pgSchema.workspaceRoles.workspaceId, workspaceId));
    return rows.map((r) => ({ id: r.id, name: r.name, scopes: JSON.parse(r.scopesJson) as string[] }));
  }
  async updateWorkspaceRole(workspaceId: string, roleId: string, patch: { name?: string; scopes?: string[] }) {
    const rows = await this.orm
      .update(pgSchema.workspaceRoles)
      .set({
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.scopes !== undefined ? { scopesJson: JSON.stringify(patch.scopes) } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(pgSchema.workspaceRoles.workspaceId, workspaceId), eq(pgSchema.workspaceRoles.id, roleId)))
      .returning();
    const r = rows[0];
    return r ? { id: r.id, name: r.name, scopes: JSON.parse(r.scopesJson) as string[] } : null;
  }
  async deleteWorkspaceRole(workspaceId: string, roleId: string): Promise<void> {
    await this.orm.delete(pgSchema.workspaceRoles).where(and(eq(pgSchema.workspaceRoles.workspaceId, workspaceId), eq(pgSchema.workspaceRoles.id, roleId)));
  }

  async getWorkspaceSettings(workspaceId: string): Promise<Record<string, unknown>> {
    const rows = await this.orm.select().from(pgSchema.workspaceSettings).where(eq(pgSchema.workspaceSettings.workspaceId, workspaceId)).limit(1);
    return rows[0] ? (JSON.parse(rows[0].settingsJson) as Record<string, unknown>) : {};
  }
  async upsertWorkspaceSettings(workspaceId: string, settings: Record<string, unknown>): Promise<void> {
    const settingsJson = JSON.stringify(settings);
    await this.orm
      .insert(pgSchema.workspaceSettings)
      .values({ workspaceId, settingsJson })
      .onConflictDoUpdate({ target: pgSchema.workspaceSettings.workspaceId, set: { settingsJson, updatedAt: new Date() } });
  }

  async getProjectDraft(projectId: string): Promise<Record<string, unknown> | null> {
    const rows = await this.orm.select().from(pgSchema.projectDrafts).where(eq(pgSchema.projectDrafts.projectId, projectId)).limit(1);
    return rows[0]?.draftJson ? (JSON.parse(rows[0].draftJson) as Record<string, unknown>) : null;
  }
  async upsertProjectDraft(projectId: string, draft: Record<string, unknown> | null): Promise<void> {
    const draftJson = draft === null ? null : JSON.stringify(draft);
    await this.orm
      .insert(pgSchema.projectDrafts)
      .values({ projectId, draftJson, logicJson: '[]' })
      .onConflictDoUpdate({ target: pgSchema.projectDrafts.projectId, set: { draftJson, updatedAt: new Date() } });
  }
  async getProjectLogic(projectId: string): Promise<unknown[]> {
    const rows = await this.orm.select().from(pgSchema.projectDrafts).where(eq(pgSchema.projectDrafts.projectId, projectId)).limit(1);
    return rows[0] ? (JSON.parse(rows[0].logicJson) as unknown[]) : [];
  }
  async upsertProjectLogic(projectId: string, flows: unknown[]): Promise<void> {
    const logicJson = JSON.stringify(flows);
    await this.orm
      .insert(pgSchema.projectDrafts)
      .values({ projectId, draftJson: null, logicJson })
      .onConflictDoUpdate({ target: pgSchema.projectDrafts.projectId, set: { logicJson, updatedAt: new Date() } });
  }

  async createPaymentMethod(pm: { id: string; userId: string; brand: string; last4: string }): Promise<void> {
    await this.orm.insert(pgSchema.paymentMethods).values(pm);
  }
  async listPaymentMethods(userId: string) {
    const rows = await this.orm.select().from(pgSchema.paymentMethods).where(eq(pgSchema.paymentMethods.userId, userId));
    return rows.map((r) => ({ id: r.id, brand: r.brand, last4: r.last4 }));
  }
  async deletePaymentMethod(userId: string, pmId: string): Promise<void> {
    await this.orm.delete(pgSchema.paymentMethods).where(and(eq(pgSchema.paymentMethods.userId, userId), eq(pgSchema.paymentMethods.id, pmId)));
  }
}

export class SqliteApisStore implements ApisStore {
  readonly backend = 'sqlite' as const;
  private db: Database.Database;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
  }

  async init(): Promise<void> {
    this.db.exec(SQLITE_DDL);
  }

  async ping(): Promise<boolean> {
    const row = this.db.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
    return Boolean(row?.ok);
  }

  async close(): Promise<void> {
    this.db.close();
  }

  async findUserByEmail(email: string): Promise<UserRow | null> {
    const row = this.db.prepare('SELECT * FROM users WHERE email = ? LIMIT 1').get(email.toLowerCase()) as Record<string, unknown> | undefined;
    return row ? mapUser(row) : null;
  }

  async findUserById(id: string): Promise<UserRow | null> {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ? LIMIT 1').get(id) as Record<string, unknown> | undefined;
    return row ? mapUser(row) : null;
  }

  async createUser(user: Omit<UserRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<UserRow> {
    this.db
      .prepare(
        `INSERT INTO users (id, email, password_hash, name, company, role, totp_secret, totp_enabled, totp_last_step, recovery_codes_json, failed_attempts, locked_until)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        user.id,
        user.email.toLowerCase(),
        user.passwordHash,
        user.name,
        user.company,
        user.role,
        user.totpSecret,
        user.totpEnabled ? 1 : 0,
        user.totpLastStep,
        user.recoveryCodesJson,
        user.failedAttempts,
        user.lockedUntil
      );
    return (await this.findUserById(user.id))!;
  }

  async activateUserTotp(userId: string, step: number): Promise<void> {
    this.db
      .prepare("UPDATE users SET totp_enabled = 1, totp_last_step = ?, updated_at = datetime('now'), row_version = row_version + 1 WHERE id = ?")
      .run(step, userId);
  }

  async recordFailedLogin(userId: string, maxAttempts: number, lockMinutes: number): Promise<void> {
    const u = await this.findUserById(userId);
    if (!u) return;
    const nextAttempts = u.failedAttempts + 1;
    const lockedUntil =
      nextAttempts >= maxAttempts ? new Date(Date.now() + lockMinutes * 60_000).toISOString() : u.lockedUntil;
    this.db
      .prepare("UPDATE users SET failed_attempts = ?, locked_until = ?, updated_at = datetime('now'), row_version = row_version + 1 WHERE id = ?")
      .run(nextAttempts, lockedUntil, userId);
  }

  async resetFailedLogin(userId: string, step?: number): Promise<void> {
    if (step !== undefined) {
      this.db
        .prepare("UPDATE users SET failed_attempts = 0, locked_until = NULL, totp_last_step = ?, updated_at = datetime('now'), row_version = row_version + 1 WHERE id = ?")
        .run(step, userId);
    } else {
      this.db
        .prepare("UPDATE users SET failed_attempts = 0, locked_until = NULL, updated_at = datetime('now'), row_version = row_version + 1 WHERE id = ?")
        .run(userId);
    }
  }

  async updateUserProfile(userId: string, patch: { name?: string; company?: string | null; role?: string | null }): Promise<UserRow | null> {
    const u = await this.findUserById(userId);
    if (!u) return null;
    this.db
      .prepare("UPDATE users SET name = ?, company = ?, role = ?, updated_at = datetime('now'), row_version = row_version + 1 WHERE id = ?")
      .run(
        patch.name ?? u.name,
        patch.company !== undefined ? patch.company : u.company,
        patch.role !== undefined ? patch.role : u.role,
        userId
      );
    return this.findUserById(userId);
  }

  async updateUserPassword(userId: string, newPasswordHash: string): Promise<void> {
    this.db
      .prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now'), row_version = row_version + 1 WHERE id = ?")
      .run(newPasswordHash, userId);
  }

  async deleteUser(userId: string): Promise<void> {
    this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
    this.db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  }

  async createSession(s: Omit<SessionRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<SessionRow> {
    this.db
      .prepare(
        `INSERT INTO sessions (id, user_id, family_id, refresh_token_hash, device_hash, network_group, rotation_count, expires_at, revoked_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(s.id, s.userId, s.familyId, s.refreshTokenHash, s.deviceHash, s.networkGroup, s.rotationCount, s.expiresAt, s.revokedAt);
    return (await this.findSessionById(s.id))!;
  }

  async findSessionById(id: string): Promise<SessionRow | null> {
    const row = this.db.prepare('SELECT * FROM sessions WHERE id = ? LIMIT 1').get(id) as Record<string, unknown> | undefined;
    return row ? mapSession(row) : null;
  }

  async findSessionByRefreshHash(hash: string): Promise<SessionRow | null> {
    const row = this.db.prepare('SELECT * FROM sessions WHERE refresh_token_hash = ? LIMIT 1').get(hash) as Record<string, unknown> | undefined;
    return row ? mapSession(row) : null;
  }

  async listUserSessions(userId: string): Promise<SessionRow[]> {
    const rows = this.db.prepare('SELECT * FROM sessions WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at DESC').all(userId) as Record<string, unknown>[];
    return rows.map(mapSession);
  }

  async rotateSession(sessionId: string, newRefreshHash: string, newExpiresAt: string): Promise<SessionRow | null> {
    const info = this.db
      .prepare(
        `UPDATE sessions
         SET refresh_token_hash = ?, expires_at = ?, rotation_count = rotation_count + 1, updated_at = datetime('now'), row_version = row_version + 1
         WHERE id = ? AND revoked_at IS NULL`
      )
      .run(newRefreshHash, newExpiresAt, sessionId);
    if (info.changes === 0) return null;
    return this.findSessionById(sessionId);
  }

  async revokeSession(sessionId: string): Promise<void> {
    this.db
      .prepare("UPDATE sessions SET revoked_at = datetime('now'), updated_at = datetime('now'), row_version = row_version + 1 WHERE id = ?")
      .run(sessionId);
  }

  async revokeAllUserSessions(userId: string): Promise<void> {
    this.db
      .prepare("UPDATE sessions SET revoked_at = datetime('now'), updated_at = datetime('now'), row_version = row_version + 1 WHERE user_id = ? AND revoked_at IS NULL")
      .run(userId);
  }

  async listWorkspacesForUser(userId: string, division?: Division): Promise<WorkspaceRow[]> {
    const rows = division
      ? (this.db.prepare('SELECT * FROM workspaces WHERE owner_id = ? AND division = ? ORDER BY created_at ASC').all(userId, division) as Record<string, unknown>[])
      : (this.db.prepare('SELECT * FROM workspaces WHERE owner_id = ? ORDER BY created_at ASC').all(userId) as Record<string, unknown>[]);
    return rows.map(mapWorkspace);
  }

  async findWorkspaceById(id: string): Promise<WorkspaceRow | null> {
    const row = this.db.prepare('SELECT * FROM workspaces WHERE id = ? LIMIT 1').get(id) as Record<string, unknown> | undefined;
    return row ? mapWorkspace(row) : null;
  }

  async findWorkspaceForDivision(ownerId: string, division: Division): Promise<WorkspaceRow | null> {
    const row = this.db.prepare('SELECT * FROM workspaces WHERE owner_id = ? AND division = ? LIMIT 1').get(ownerId, division) as Record<string, unknown> | undefined;
    return row ? mapWorkspace(row) : null;
  }

  async createWorkspace(ws: Omit<WorkspaceRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<WorkspaceRow> {
    this.db
      .prepare('INSERT INTO workspaces (id, owner_id, name, slug, division, tier, state) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(ws.id, ws.ownerId, ws.name, ws.slug, ws.division, ws.tier, ws.state);
    return (await this.findWorkspaceById(ws.id))!;
  }

  async listProjectsForUser(userId: string, division?: Division): Promise<ProjectRow[]> {
    const rows = division
      ? (this.db.prepare('SELECT * FROM projects WHERE user_id = ? AND division = ? ORDER BY updated_at DESC').all(userId, division) as Record<string, unknown>[])
      : (this.db.prepare('SELECT * FROM projects WHERE user_id = ? ORDER BY updated_at DESC').all(userId) as Record<string, unknown>[]);
    return rows.map(mapProject);
  }

  async findProjectById(id: string): Promise<ProjectRow | null> {
    const row = this.db.prepare('SELECT * FROM projects WHERE id = ? LIMIT 1').get(id) as Record<string, unknown> | undefined;
    return row ? mapProject(row) : null;
  }

  async createProject(p: Omit<ProjectRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<ProjectRow> {
    this.db
      .prepare(
        `INSERT INTO projects (id, workspace_id, user_id, division, name, slug, description, project_type, status, blueprint_json, blueprint_hash, blueprint_version, build_state_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(p.id, p.workspaceId, p.userId, p.division, p.name, p.slug, p.description, p.projectType, p.status, p.blueprintJson, p.blueprintHash, p.blueprintVersion, p.buildStateJson);
    return (await this.findProjectById(p.id))!;
  }

  async updateProjectBlueprint(
    projectId: string,
    expectedVersion: number,
    blueprintJson: string,
    blueprintHash: string
  ): Promise<{ updated: boolean; currentVersion: number; project: ProjectRow | null }> {
    const info = this.db
      .prepare(
        `UPDATE projects
         SET blueprint_json = ?, blueprint_hash = ?, blueprint_version = blueprint_version + 1, updated_at = datetime('now'), row_version = row_version + 1
         WHERE id = ? AND blueprint_version = ?`
      )
      .run(blueprintJson, blueprintHash, projectId, expectedVersion);
    const current = await this.findProjectById(projectId);
    return {
      updated: info.changes > 0,
      currentVersion: current?.blueprintVersion ?? 0,
      project: current,
    };
  }

  async updateProjectBuildState(projectId: string, buildStateJson: string, status?: string): Promise<ProjectRow | null> {
    const p = await this.findProjectById(projectId);
    if (!p) return null;
    this.db
      .prepare("UPDATE projects SET build_state_json = ?, status = ?, updated_at = datetime('now'), row_version = row_version + 1 WHERE id = ?")
      .run(buildStateJson, status ?? p.status, projectId);
    return this.findProjectById(projectId);
  }

  async listCheckpoints(projectId: string): Promise<CheckpointRow[]> {
    const rows = this.db.prepare('SELECT * FROM checkpoints WHERE project_id = ? ORDER BY created_at DESC').all(projectId) as Record<string, unknown>[];
    return rows.map(mapCheckpoint);
  }

  async findCheckpointById(id: string): Promise<CheckpointRow | null> {
    const row = this.db.prepare('SELECT * FROM checkpoints WHERE id = ? LIMIT 1').get(id) as Record<string, unknown> | undefined;
    return row ? mapCheckpoint(row) : null;
  }

  async createCheckpoint(cp: Omit<CheckpointRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<CheckpointRow> {
    this.db
      .prepare(
        `INSERT INTO checkpoints (id, project_id, content_address, blueprint_json, patch_json, cause, author_id, author_kind, label)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(cp.id, cp.projectId, cp.contentAddress, cp.blueprintJson, cp.patchJson, cp.cause, cp.authorId, cp.authorKind, cp.label);
    return (await this.findCheckpointById(cp.id))!;
  }

  async renameCheckpoint(id: string, label: string): Promise<CheckpointRow | null> {
    this.db
      .prepare("UPDATE checkpoints SET label = ?, updated_at = datetime('now'), row_version = row_version + 1 WHERE id = ?")
      .run(label, id);
    return this.findCheckpointById(id);
  }

  async listDeployments(projectId?: string): Promise<DeploymentRow[]> {
    const rows = projectId
      ? (this.db.prepare('SELECT * FROM deployments WHERE project_id = ? ORDER BY created_at DESC').all(projectId) as Record<string, unknown>[])
      : (this.db.prepare('SELECT * FROM deployments ORDER BY created_at DESC').all() as Record<string, unknown>[]);
    return rows.map(mapDeployment);
  }

  async findDeploymentById(id: string): Promise<DeploymentRow | null> {
    const row = this.db.prepare('SELECT * FROM deployments WHERE id = ? LIMIT 1').get(id) as Record<string, unknown> | undefined;
    return row ? mapDeployment(row) : null;
  }

  async createDeployment(dep: Omit<DeploymentRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<DeploymentRow> {
    this.db
      .prepare(
        `INSERT INTO deployments (id, project_id, workspace_id, actor_id, blueprint_hash, manifest_json, target, status, stages_json, live_address, duration_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(dep.id, dep.projectId, dep.workspaceId, dep.actorId, dep.blueprintHash, dep.manifestJson, dep.target, dep.status, dep.stagesJson, dep.liveAddress, dep.durationMs);
    return (await this.findDeploymentById(dep.id))!;
  }

  async updateDeployment(
    id: string,
    patch: { status: string; stagesJson: string; liveAddress?: string | null; durationMs?: number | null }
  ): Promise<DeploymentRow | null> {
    const existing = await this.findDeploymentById(id);
    if (!existing) return null;
    this.db
      .prepare("UPDATE deployments SET status = ?, stages_json = ?, live_address = ?, duration_ms = ?, updated_at = datetime('now'), row_version = row_version + 1 WHERE id = ?")
      .run(
        patch.status,
        patch.stagesJson,
        patch.liveAddress !== undefined ? patch.liveAddress : existing.liveAddress,
        patch.durationMs !== undefined ? patch.durationMs : existing.durationMs,
        id
      );
    return this.findDeploymentById(id);
  }

  async writeAuditEvent(ev: Omit<AuditEventRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<AuditEventRow> {
    this.db
      .prepare(
        `INSERT INTO audit_events (id, actor_id, workspace_id, project_id, action, outcome, network_address, details_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(ev.id, ev.actorId, ev.workspaceId, ev.projectId, ev.action, ev.outcome, ev.networkAddress, ev.detailsJson);
    const row = this.db.prepare('SELECT * FROM audit_events WHERE id = ? LIMIT 1').get(ev.id) as Record<string, unknown>;
    return mapAudit(row);
  }

  async listAuditEvents(limit = 100): Promise<AuditEventRow[]> {
    const rows = this.db.prepare('SELECT * FROM audit_events ORDER BY created_at DESC LIMIT ?').all(limit) as Record<string, unknown>[];
    return rows.map(mapAudit);
  }

  async upsertWorkspaceMember(m: { id: string; workspaceId: string; userId: string; role: string }): Promise<void> {
    this.db.prepare(
      `INSERT INTO workspace_members (id, workspace_id, user_id, role) VALUES (?, ?, ?, ?)
       ON CONFLICT(workspace_id, user_id) DO UPDATE SET role = excluded.role, updated_at = datetime('now'), row_version = row_version + 1`
    ).run(m.id, m.workspaceId, m.userId, m.role);
  }
  async listWorkspaceMembers(workspaceId: string) {
    const rows = this.db.prepare('SELECT id, workspace_id, user_id, role, created_at FROM workspace_members WHERE workspace_id = ?').all(workspaceId) as Record<string, unknown>[];
    return rows.map((r) => ({ id: String(r.id), workspaceId: String(r.workspace_id), userId: String(r.user_id), role: String(r.role), createdAt: String(r.created_at) }));
  }
  async getWorkspaceMemberRole(workspaceId: string, userId: string): Promise<string | null> {
    const r = this.db.prepare('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ? LIMIT 1').get(workspaceId, userId) as Record<string, unknown> | undefined;
    return r ? String(r.role) : null;
  }
  async removeWorkspaceMember(workspaceId: string, userId: string): Promise<void> {
    this.db.prepare('DELETE FROM workspace_members WHERE workspace_id = ? AND user_id = ?').run(workspaceId, userId);
  }
  async transferWorkspaceOwnership(workspaceId: string, newOwnerId: string): Promise<WorkspaceRow | null> {
    this.db.prepare("UPDATE workspaces SET owner_id = ?, updated_at = datetime('now'), row_version = row_version + 1 WHERE id = ?").run(newOwnerId, workspaceId);
    return this.findWorkspaceById(workspaceId);
  }
  async deleteWorkspace(workspaceId: string): Promise<void> {
    this.db.prepare('DELETE FROM workspace_members WHERE workspace_id = ?').run(workspaceId);
    this.db.prepare('DELETE FROM workspaces WHERE id = ?').run(workspaceId);
  }
  async insertDeploymentRecord(rec: { id: string; deploymentId: string; collection: string; recordKey: string; dataJson: string; actorId: string }): Promise<void> {
    this.db.prepare('INSERT INTO deployment_records (id, deployment_id, collection, record_key, data_json, actor_id) VALUES (?, ?, ?, ?, ?, ?)').run(rec.id, rec.deploymentId, rec.collection, rec.recordKey, rec.dataJson, rec.actorId);
  }
  async listDeploymentRecords(deploymentId: string, collection?: string, limit = 50, offset = 0) {
    const rows = collection
      ? (this.db.prepare('SELECT * FROM deployment_records WHERE deployment_id = ? AND collection = ? ORDER BY created_at DESC LIMIT ? OFFSET ?').all(deploymentId, collection, limit, offset) as Record<string, unknown>[])
      : (this.db.prepare('SELECT * FROM deployment_records WHERE deployment_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?').all(deploymentId, limit, offset) as Record<string, unknown>[]);
    return rows.map((r) => ({ id: String(r.id), deploymentId: String(r.deployment_id), collection: String(r.collection), recordKey: String(r.record_key), dataJson: String(r.data_json), actorId: String(r.actor_id), createdAt: String(r.created_at) }));
  }
  async createWebhook(wh: { id: string; deploymentId: string; targetUrl: string; eventsJson: string; secretHash: string }): Promise<void> {
    this.db.prepare('INSERT INTO webhooks (id, deployment_id, target_url, events_json, secret_hash) VALUES (?, ?, ?, ?, ?)').run(wh.id, wh.deploymentId, wh.targetUrl, wh.eventsJson, wh.secretHash);
  }
  async listWebhooks(deploymentId: string) {
    const rows = this.db.prepare('SELECT id, deployment_id, target_url, events_json, created_at FROM webhooks WHERE deployment_id = ?').all(deploymentId) as Record<string, unknown>[];
    return rows.map((r) => ({ id: String(r.id), deploymentId: String(r.deployment_id), targetUrl: String(r.target_url), eventsJson: String(r.events_json), createdAt: String(r.created_at) }));
  }
  async recordWebhookDelivery(del: { id: string; webhookId: string; deploymentId: string; eventType: string; statusCode: number; ok: boolean }): Promise<void> {
    this.db.prepare('INSERT INTO webhook_deliveries (id, webhook_id, deployment_id, event_type, status_code, ok) VALUES (?, ?, ?, ?, ?, ?)').run(del.id, del.webhookId, del.deploymentId, del.eventType, del.statusCode, del.ok ? 1 : 0);
  }
  async listWebhookDeliveries(deploymentId: string) {
    const rows = this.db.prepare('SELECT * FROM webhook_deliveries WHERE deployment_id = ? ORDER BY created_at DESC LIMIT 100').all(deploymentId) as Record<string, unknown>[];
    return rows.map((r) => ({ id: String(r.id), webhookId: String(r.webhook_id), eventType: String(r.event_type), statusCode: Number(r.status_code), ok: Boolean(r.ok), createdAt: String(r.created_at) }));
  }
  async createAccessKey(k: { id: string; workspaceId: string; name: string; keyHash: string; prefix: string; scopesJson: string; rateLimit: number; expiresAt: string | null }): Promise<void> {
    this.db.prepare('INSERT INTO access_keys (id, workspace_id, name, key_hash, prefix, scopes_json, rate_limit, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(k.id, k.workspaceId, k.name, k.keyHash, k.prefix, k.scopesJson, k.rateLimit, k.expiresAt);
  }
  async listAccessKeys(workspaceId: string) {
    const rows = this.db.prepare('SELECT id, workspace_id, name, prefix, scopes_json, rate_limit, expires_at, revoked_at, created_at FROM access_keys WHERE workspace_id = ? ORDER BY created_at DESC').all(workspaceId) as Record<string, unknown>[];
    return rows.map((r) => ({ id: String(r.id), workspaceId: String(r.workspace_id), name: String(r.name), prefix: String(r.prefix), scopesJson: String(r.scopes_json), rateLimit: Number(r.rate_limit), expiresAt: r.expires_at ? String(r.expires_at) : null, revokedAt: r.revoked_at ? String(r.revoked_at) : null, createdAt: String(r.created_at) }));
  }
  async findAccessKeyByHash(keyHash: string) {
    const r = this.db.prepare('SELECT id, workspace_id, scopes_json, rate_limit, expires_at, revoked_at FROM access_keys WHERE key_hash = ? LIMIT 1').get(keyHash) as Record<string, unknown> | undefined;
    return r ? { id: String(r.id), workspaceId: String(r.workspace_id), scopesJson: String(r.scopes_json), rateLimit: Number(r.rate_limit), expiresAt: r.expires_at ? String(r.expires_at) : null, revokedAt: r.revoked_at ? String(r.revoked_at) : null } : null;
  }
  async revokeAccessKey(id: string, workspaceId: string): Promise<void> {
    this.db.prepare("UPDATE access_keys SET revoked_at = datetime('now'), updated_at = datetime('now'), row_version = row_version + 1 WHERE id = ? AND workspace_id = ?").run(id, workspaceId);
  }
  async createSupportRequest(s: { id: string; workspaceId: string; actorId: string; subject: string; details: string }): Promise<void> {
    this.db.prepare('INSERT INTO support_requests (id, workspace_id, actor_id, subject, details) VALUES (?, ?, ?, ?, ?)').run(s.id, s.workspaceId, s.actorId, s.subject, s.details);
  }
  async listSupportRequests(workspaceId?: string) {
    const rows = workspaceId
      ? (this.db.prepare('SELECT * FROM support_requests WHERE workspace_id = ? ORDER BY created_at DESC').all(workspaceId) as Record<string, unknown>[])
      : (this.db.prepare('SELECT * FROM support_requests ORDER BY created_at DESC LIMIT 100').all() as Record<string, unknown>[]);
    return rows.map((r) => ({ id: String(r.id), workspaceId: String(r.workspace_id), actorId: String(r.actor_id), subject: String(r.subject), details: String(r.details), status: String(r.status), createdAt: String(r.created_at) }));
  }
  async closeSupportRequest(id: string): Promise<void> {
    this.db.prepare("UPDATE support_requests SET status = 'closed', updated_at = datetime('now'), row_version = row_version + 1 WHERE id = ?").run(id);
  }
  async listAllUsers() {
    const rows = this.db.prepare('SELECT id, email, name, totp_enabled, created_at FROM users ORDER BY created_at DESC LIMIT 200').all() as Record<string, unknown>[];
    return rows.map((r) => ({ id: String(r.id), email: String(r.email), name: String(r.name), totpEnabled: Boolean(r.totp_enabled), createdAt: String(r.created_at) }));
  }
  async listAllProjects() {
    const rows = this.db.prepare('SELECT id, workspace_id, name, division, project_type, status, blueprint_version, created_at FROM projects ORDER BY created_at DESC LIMIT 200').all() as Record<string, unknown>[];
    return rows.map((r) => ({ id: String(r.id), workspaceId: String(r.workspace_id), name: String(r.name), division: String(r.division), projectType: String(r.project_type), status: String(r.status), blueprintVersion: Number(r.blueprint_version), createdAt: String(r.created_at) }));
  }
  async getStateJson<T>(key: string): Promise<T | null> {
    const r = this.db.prepare('SELECT value_json FROM kv_state WHERE state_key = ? LIMIT 1').get(key) as Record<string, unknown> | undefined;
    return r ? (JSON.parse(String(r.value_json)) as T) : null;
  }
  async setStateJson(key: string, value: unknown): Promise<void> {
    this.db.prepare(
      `INSERT INTO kv_state (state_key, value_json) VALUES (?, ?)
       ON CONFLICT(state_key) DO UPDATE SET value_json = excluded.value_json, updated_at = datetime('now'), row_version = row_version + 1`
    ).run(key, JSON.stringify(value));
  }
  async deleteStateKey(key: string): Promise<void> {
    this.db.prepare('DELETE FROM kv_state WHERE state_key = ?').run(key);
  }
  async upsertSubscription(s: { id: string; workspaceId: string; division: string; tierId: string; status: string; cancelAtPeriodEnd: boolean; addOnsJson: string; dunningNoticesJson: string }): Promise<void> {
    this.db.prepare(
      `INSERT INTO subscriptions (id, workspace_id, division, tier_id, status, cancel_at_period_end, add_ons_json, dunning_notices_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(workspace_id) DO UPDATE SET tier_id = excluded.tier_id, status = excluded.status, cancel_at_period_end = excluded.cancel_at_period_end, add_ons_json = excluded.add_ons_json, dunning_notices_json = excluded.dunning_notices_json, updated_at = datetime('now'), row_version = row_version + 1`
    ).run(s.id, s.workspaceId, s.division, s.tierId, s.status, s.cancelAtPeriodEnd ? 1 : 0, s.addOnsJson, s.dunningNoticesJson);
  }
  async getSubscription(workspaceId: string) {
    const r = this.db.prepare('SELECT * FROM subscriptions WHERE workspace_id = ? LIMIT 1').get(workspaceId) as Record<string, unknown> | undefined;
    return r ? { id: String(r.id), workspaceId: String(r.workspace_id), division: String(r.division), tierId: String(r.tier_id), status: String(r.status), cancelAtPeriodEnd: Boolean(r.cancel_at_period_end), addOnsJson: String(r.add_ons_json), dunningNoticesJson: String(r.dunning_notices_json), updatedAt: String(r.updated_at) } : null;
  }
  async insertInvoice(inv: { id: string; workspaceId: string; tierId: string; status: string; totalUsd: number; linesJson: string; viewAddress: string; documentAddress: string }): Promise<void> {
    this.db.prepare('INSERT INTO invoices (id, workspace_id, tier_id, status, total_usd, lines_json, view_address, document_address) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(inv.id, inv.workspaceId, inv.tierId, inv.status, inv.totalUsd, inv.linesJson, inv.viewAddress, inv.documentAddress);
  }
  async listInvoices(workspaceId: string) {
    const rows = this.db.prepare('SELECT * FROM invoices WHERE workspace_id = ? ORDER BY created_at DESC').all(workspaceId) as Record<string, unknown>[];
    return rows.map((r) => ({ id: String(r.id), workspaceId: String(r.workspace_id), tierId: String(r.tier_id), status: String(r.status), totalUsd: Number(r.total_usd), linesJson: String(r.lines_json), viewAddress: String(r.view_address), documentAddress: String(r.document_address), createdAt: String(r.created_at) }));
  }
  async incrementLicenceSequence(deploymentId: string): Promise<number> {
    this.db.prepare(
      `INSERT INTO licence_state (deployment_id, sequence, suspended) VALUES (?, 1, 0)
       ON CONFLICT(deployment_id) DO UPDATE SET sequence = sequence + 1, updated_at = datetime('now'), row_version = row_version + 1`
    ).run(deploymentId);
    const r = this.db.prepare('SELECT sequence FROM licence_state WHERE deployment_id = ? LIMIT 1').get(deploymentId) as Record<string, unknown>;
    return Number(r.sequence);
  }
  async setDeploymentSuspended(deploymentId: string, suspended: boolean): Promise<void> {
    this.db.prepare(
      `INSERT INTO licence_state (deployment_id, sequence, suspended) VALUES (?, 0, ?)
       ON CONFLICT(deployment_id) DO UPDATE SET suspended = excluded.suspended, updated_at = datetime('now'), row_version = row_version + 1`
    ).run(deploymentId, suspended ? 1 : 0);
  }
  async isDeploymentSuspended(deploymentId: string): Promise<boolean> {
    const r = this.db.prepare('SELECT suspended FROM licence_state WHERE deployment_id = ? LIMIT 1').get(deploymentId) as Record<string, unknown> | undefined;
    return r ? Boolean(r.suspended) : false;
  }
  async recordTenantUsage(tenantId: string, delta: Partial<{ transactions: number; requests: number; storageMb: number; seats: number; validators: number }>) {
    const cur = await this.getTenantUsage(tenantId);
    const next = {
      transactions: cur.transactions + (delta.transactions ?? 0),
      requests: cur.requests + (delta.requests ?? 0),
      storageMb: delta.storageMb ?? cur.storageMb,
      seats: delta.seats ?? cur.seats,
      validators: delta.validators ?? cur.validators,
    };
    this.db.prepare(
      `INSERT INTO tenant_usage (tenant_id, transactions, requests, storage_mb, seats, validators) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id) DO UPDATE SET transactions = excluded.transactions, requests = excluded.requests, storage_mb = excluded.storage_mb, seats = excluded.seats, validators = excluded.validators, updated_at = datetime('now'), row_version = row_version + 1`
    ).run(tenantId, next.transactions, next.requests, next.storageMb, next.seats, next.validators);
    return next;
  }
  async getTenantUsage(tenantId: string) {
    const r = this.db.prepare('SELECT * FROM tenant_usage WHERE tenant_id = ? LIMIT 1').get(tenantId) as Record<string, unknown> | undefined;
    return r ? { transactions: Number(r.transactions), requests: Number(r.requests), storageMb: Number(r.storage_mb), seats: Number(r.seats), validators: Number(r.validators) } : { transactions: 0, requests: 0, storageMb: 0, seats: 1, validators: 3 };
  }
  async claimRelayerNonce(nonceKey: string, deploymentId: string, authoriser: string): Promise<boolean> {
    const info = this.db.prepare('INSERT OR IGNORE INTO relayer_nonces (nonce_key, deployment_id, authoriser) VALUES (?, ?, ?)').run(nonceKey, deploymentId, authoriser);
    return info.changes > 0;
  }
  async getRelayerCount(quotaKey: string): Promise<number> {
    const r = this.db.prepare('SELECT count FROM relayer_quotas WHERE quota_key = ? LIMIT 1').get(quotaKey) as Record<string, unknown> | undefined;
    return r ? Number(r.count) : 0;
  }
  async incrementRelayerCount(quotaKey: string): Promise<number> {
    this.db.prepare(
      `INSERT INTO relayer_quotas (quota_key, count, throttled) VALUES (?, 1, 0)
       ON CONFLICT(quota_key) DO UPDATE SET count = count + 1, updated_at = datetime('now'), row_version = row_version + 1`
    ).run(quotaKey);
    return this.getRelayerCount(quotaKey);
  }
  async setRelayerThrottled(quotaKey: string, throttled: boolean): Promise<void> {
    this.db.prepare(
      `INSERT INTO relayer_quotas (quota_key, count, throttled) VALUES (?, 0, ?)
       ON CONFLICT(quota_key) DO UPDATE SET throttled = excluded.throttled, updated_at = datetime('now'), row_version = row_version + 1`
    ).run(quotaKey, throttled ? 1 : 0);
  }
  async isRelayerThrottled(quotaKey: string): Promise<boolean> {
    const r = this.db.prepare('SELECT throttled FROM relayer_quotas WHERE quota_key = ? LIMIT 1').get(quotaKey) as Record<string, unknown> | undefined;
    return r ? Boolean(r.throttled) : false;
  }

  async insertTelemetrySample(sample: { id: string; deploymentId: string; recordedAt: string; ok: boolean; latencyMs: number; errorRatePct: number }): Promise<void> {
    this.db.prepare('INSERT INTO telemetry_samples (id, deployment_id, recorded_at, ok, latency_ms, error_rate_pct) VALUES (?, ?, ?, ?, ?, ?)').run(
      sample.id, sample.deploymentId, sample.recordedAt, sample.ok ? 1 : 0, sample.latencyMs, sample.errorRatePct
    );
  }
  async listTelemetrySamples(deploymentId: string, limit = 200) {
    const rows = this.db.prepare('SELECT * FROM telemetry_samples WHERE deployment_id = ? ORDER BY recorded_at DESC LIMIT ?').all(deploymentId, limit) as Record<string, unknown>[];
    return rows.map((r) => ({ deploymentId: String(r.deployment_id), recordedAt: String(r.recorded_at), ok: Boolean(r.ok), latencyMs: Number(r.latency_ms), errorRatePct: Number(r.error_rate_pct) }));
  }
  async insertTelemetryAlert(alert: { id: string; deploymentId: string; severity: 'warning' | 'critical'; rule: string; message: string; raisedAt: string }): Promise<void> {
    this.db.prepare('INSERT INTO telemetry_alerts (id, deployment_id, severity, rule, message, raised_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      alert.id, alert.deploymentId, alert.severity, alert.rule, alert.message, alert.raisedAt
    );
  }
  async listTelemetryAlerts(deploymentId?: string, limit = 500) {
    const rows = (deploymentId
      ? this.db.prepare('SELECT * FROM telemetry_alerts WHERE deployment_id = ? ORDER BY raised_at DESC LIMIT ?').all(deploymentId, limit)
      : this.db.prepare('SELECT * FROM telemetry_alerts ORDER BY raised_at DESC LIMIT ?').all(limit)) as Record<string, unknown>[];
    return rows.map((r) => ({ id: String(r.id), deploymentId: String(r.deployment_id), severity: String(r.severity) as 'warning' | 'critical', rule: String(r.rule), message: String(r.message), raisedAt: String(r.raised_at) }));
  }

  async createWorkspaceInvite(inv: { id: string; workspaceId: string; email: string; role: string }): Promise<void> {
    this.db.prepare("INSERT INTO workspace_invites (id, workspace_id, email, role, status) VALUES (?, ?, ?, ?, 'pending')").run(inv.id, inv.workspaceId, inv.email, inv.role);
  }
  async listWorkspaceInvites(workspaceId: string) {
    const rows = this.db.prepare('SELECT * FROM workspace_invites WHERE workspace_id = ?').all(workspaceId) as Record<string, unknown>[];
    return rows.map((r) => ({ id: String(r.id), email: String(r.email), role: String(r.role), status: String(r.status), acceptedBy: r.accepted_by ? String(r.accepted_by) : null }));
  }
  async acceptWorkspaceInvite(workspaceId: string, inviteId: string, userId: string): Promise<void> {
    this.db.prepare("UPDATE workspace_invites SET status = 'accepted', accepted_by = ?, updated_at = datetime('now') WHERE workspace_id = ? AND id = ?").run(userId, workspaceId, inviteId);
  }
  async deleteWorkspaceInvite(workspaceId: string, inviteId: string): Promise<void> {
    this.db.prepare('DELETE FROM workspace_invites WHERE workspace_id = ? AND id = ?').run(workspaceId, inviteId);
  }

  async createWorkspaceRole(role: { id: string; workspaceId: string; name: string; scopes: string[] }): Promise<void> {
    this.db.prepare('INSERT INTO workspace_roles (id, workspace_id, name, scopes_json) VALUES (?, ?, ?, ?)').run(role.id, role.workspaceId, role.name, JSON.stringify(role.scopes));
  }
  async listWorkspaceRoles(workspaceId: string) {
    const rows = this.db.prepare('SELECT * FROM workspace_roles WHERE workspace_id = ?').all(workspaceId) as Record<string, unknown>[];
    return rows.map((r) => ({ id: String(r.id), name: String(r.name), scopes: JSON.parse(String(r.scopes_json)) as string[] }));
  }
  async updateWorkspaceRole(workspaceId: string, roleId: string, patch: { name?: string; scopes?: string[] }) {
    if (patch.name !== undefined) {
      this.db.prepare("UPDATE workspace_roles SET name = ?, updated_at = datetime('now') WHERE workspace_id = ? AND id = ?").run(patch.name, workspaceId, roleId);
    }
    if (patch.scopes !== undefined) {
      this.db.prepare("UPDATE workspace_roles SET scopes_json = ?, updated_at = datetime('now') WHERE workspace_id = ? AND id = ?").run(JSON.stringify(patch.scopes), workspaceId, roleId);
    }
    const r = this.db.prepare('SELECT * FROM workspace_roles WHERE workspace_id = ? AND id = ? LIMIT 1').get(workspaceId, roleId) as Record<string, unknown> | undefined;
    return r ? { id: String(r.id), name: String(r.name), scopes: JSON.parse(String(r.scopes_json)) as string[] } : null;
  }
  async deleteWorkspaceRole(workspaceId: string, roleId: string): Promise<void> {
    this.db.prepare('DELETE FROM workspace_roles WHERE workspace_id = ? AND id = ?').run(workspaceId, roleId);
  }

  async getWorkspaceSettings(workspaceId: string): Promise<Record<string, unknown>> {
    const r = this.db.prepare('SELECT settings_json FROM workspace_settings WHERE workspace_id = ? LIMIT 1').get(workspaceId) as Record<string, unknown> | undefined;
    return r ? (JSON.parse(String(r.settings_json)) as Record<string, unknown>) : {};
  }
  async upsertWorkspaceSettings(workspaceId: string, settings: Record<string, unknown>): Promise<void> {
    this.db.prepare(
      `INSERT INTO workspace_settings (workspace_id, settings_json) VALUES (?, ?)
       ON CONFLICT(workspace_id) DO UPDATE SET settings_json = excluded.settings_json, updated_at = datetime('now')`
    ).run(workspaceId, JSON.stringify(settings));
  }

  async getProjectDraft(projectId: string): Promise<Record<string, unknown> | null> {
    const r = this.db.prepare('SELECT draft_json FROM project_drafts WHERE project_id = ? LIMIT 1').get(projectId) as Record<string, unknown> | undefined;
    return r?.draft_json ? (JSON.parse(String(r.draft_json)) as Record<string, unknown>) : null;
  }
  async upsertProjectDraft(projectId: string, draft: Record<string, unknown> | null): Promise<void> {
    const draftJson = draft === null ? null : JSON.stringify(draft);
    this.db.prepare(
      `INSERT INTO project_drafts (project_id, draft_json, logic_json) VALUES (?, ?, '[]')
       ON CONFLICT(project_id) DO UPDATE SET draft_json = excluded.draft_json, updated_at = datetime('now')`
    ).run(projectId, draftJson);
  }
  async getProjectLogic(projectId: string): Promise<unknown[]> {
    const r = this.db.prepare('SELECT logic_json FROM project_drafts WHERE project_id = ? LIMIT 1').get(projectId) as Record<string, unknown> | undefined;
    return r ? (JSON.parse(String(r.logic_json)) as unknown[]) : [];
  }
  async upsertProjectLogic(projectId: string, flows: unknown[]): Promise<void> {
    this.db.prepare(
      `INSERT INTO project_drafts (project_id, draft_json, logic_json) VALUES (?, NULL, ?)
       ON CONFLICT(project_id) DO UPDATE SET logic_json = excluded.logic_json, updated_at = datetime('now')`
    ).run(projectId, JSON.stringify(flows));
  }

  async createPaymentMethod(pm: { id: string; userId: string; brand: string; last4: string }): Promise<void> {
    this.db.prepare('INSERT INTO payment_methods (id, user_id, brand, last4) VALUES (?, ?, ?, ?)').run(pm.id, pm.userId, pm.brand, pm.last4);
  }
  async listPaymentMethods(userId: string) {
    const rows = this.db.prepare('SELECT * FROM payment_methods WHERE user_id = ?').all(userId) as Record<string, unknown>[];
    return rows.map((r) => ({ id: String(r.id), brand: String(r.brand), last4: String(r.last4) }));
  }
  async deletePaymentMethod(userId: string, pmId: string): Promise<void> {
    this.db.prepare('DELETE FROM payment_methods WHERE user_id = ? AND id = ?').run(userId, pmId);
  }
}

export function createStore(databaseUrl: string | null, localDataDir: string): ApisStore {
  if (databaseUrl) {
    return new PgApisStore(databaseUrl);
  }
  const dbFile = localDataDir === ':memory:' ? ':memory:' : path.join(localDataDir, 'cerulea-apis.sqlite');
  return new SqliteApisStore(dbFile);
}
