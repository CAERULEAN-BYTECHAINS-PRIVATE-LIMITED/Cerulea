import { pgTable, text, integer, timestamp, boolean } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: text('name').notNull(),
  company: text('company'),
  role: text('role'),
  avatar: text('avatar'),
  totpSecret: text('totp_secret').notNull(),
  totpEnabled: boolean('totp_enabled').notNull().default(false),
  totpLastStep: integer('totp_last_step').notNull().default(0),
  recoveryCodesJson: text('recovery_codes_json').notNull(),
  failedAttempts: integer('failed_attempts').notNull().default(0),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
  lastSignInAt: timestamp('last_sign_in_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const subscriptions = pgTable('subscriptions', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull().unique(),
  division: text('division').notNull(),
  tierId: text('tier_id').notNull(),
  status: text('status').notNull().default('active'),
  cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
  addOnsJson: text('add_ons_json').notNull().default('{}'),
  dunningNoticesJson: text('dunning_notices_json').notNull().default('[]'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const invoices = pgTable('invoices', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  tierId: text('tier_id').notNull(),
  status: text('status').notNull().default('paid'),
  totalUsd: integer('total_usd').notNull(),
  linesJson: text('lines_json').notNull().default('[]'),
  viewAddress: text('view_address').notNull(),
  documentAddress: text('document_address').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const licenceState = pgTable('licence_state', {
  deploymentId: text('deployment_id').primaryKey(),
  sequence: integer('sequence').notNull().default(0),
  suspended: boolean('suspended').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const tenantUsage = pgTable('tenant_usage', {
  tenantId: text('tenant_id').primaryKey(),
  transactions: integer('transactions').notNull().default(0),
  requests: integer('requests').notNull().default(0),
  storageMb: integer('storage_mb').notNull().default(0),
  seats: integer('seats').notNull().default(1),
  validators: integer('validators').notNull().default(3),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const relayerNonces = pgTable('relayer_nonces', {
  nonceKey: text('nonce_key').primaryKey(),
  deploymentId: text('deployment_id').notNull(),
  authoriser: text('authoriser').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const relayerQuotas = pgTable('relayer_quotas', {
  quotaKey: text('quota_key').primaryKey(),
  count: integer('count').notNull().default(0),
  throttled: boolean('throttled').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const sessions = pgTable('sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  familyId: text('family_id').notNull(),
  refreshTokenHash: text('refresh_token_hash').notNull(),
  deviceHash: text('device_hash').notNull(),
  networkGroup: text('network_group').notNull(),
  rotationCount: integer('rotation_count').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const workspaces = pgTable('workspaces', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id').notNull(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  division: text('division').notNull(), // 'dapps' | 'enterprise' | 'govt'
  tier: text('tier').notNull().default('public_dapps'),
  state: text('state').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const projects = pgTable('projects', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  userId: text('user_id').notNull(),
  division: text('division').notNull(), // 'dapps' | 'enterprise' | 'govt'
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  description: text('description').notNull().default(''),
  projectType: text('project_type').notNull(), // 'dapp' | 'blockchain'
  status: text('status').notNull().default('draft'), // 'draft' | 'building' | 'deployed' | 'closed'
  blueprintJson: text('blueprint_json').notNull(),
  blueprintHash: text('blueprint_hash').notNull(),
  blueprintVersion: integer('blueprint_version').notNull().default(1),
  buildStateJson: text('build_state_json').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const checkpoints = pgTable('checkpoints', {
  id: text('id').primaryKey(),
  projectId: text('project_id').notNull(),
  contentAddress: text('content_address').notNull(),
  blueprintJson: text('blueprint_json').notNull(),
  patchJson: text('patch_json').notNull().default('{}'),
  cause: text('cause').notNull(),
  authorId: text('author_id').notNull(),
  authorKind: text('author_kind').notNull().default('user'), // 'user' | 'cerulea_ai'
  label: text('label').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const deployments = pgTable('deployments', {
  id: text('id').primaryKey(),
  projectId: text('project_id').notNull(),
  workspaceId: text('workspace_id').notNull(),
  actorId: text('actor_id').notNull(),
  blueprintHash: text('blueprint_hash').notNull(),
  manifestJson: text('manifest_json').notNull(),
  target: text('target').notNull().default('local'), // 'local' | 'live' | 'existing'
  status: text('status').notNull().default('pending'), // 'pending' | 'running' | 'deployed' | 'rolled_back' | 'failed'
  stagesJson: text('stages_json').notNull().default('[]'),
  liveAddress: text('live_address'),
  durationMs: integer('duration_ms'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const auditEvents = pgTable('audit_events', {
  id: text('id').primaryKey(),
  actorId: text('actor_id'),
  workspaceId: text('workspace_id'),
  projectId: text('project_id'),
  action: text('action').notNull(),
  outcome: text('outcome').notNull(), // 'success' | 'refused' | 'failed'
  networkAddress: text('network_address').notNull(),
  detailsJson: text('details_json').notNull().default('{}'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const workspaceMembers = pgTable('workspace_members', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  userId: text('user_id').notNull(),
  role: text('role').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const deploymentRecords = pgTable('deployment_records', {
  id: text('id').primaryKey(),
  deploymentId: text('deployment_id').notNull(),
  collection: text('collection').notNull(),
  recordKey: text('record_key').notNull(),
  dataJson: text('data_json').notNull(),
  actorId: text('actor_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const webhooks = pgTable('webhooks', {
  id: text('id').primaryKey(),
  deploymentId: text('deployment_id').notNull(),
  targetUrl: text('target_url').notNull(),
  eventsJson: text('events_json').notNull(),
  secretHash: text('secret_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const webhookDeliveries = pgTable('webhook_deliveries', {
  id: text('id').primaryKey(),
  webhookId: text('webhook_id').notNull(),
  deploymentId: text('deployment_id').notNull(),
  eventType: text('event_type').notNull(),
  statusCode: integer('status_code').notNull(),
  ok: boolean('ok').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const accessKeys = pgTable('access_keys', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  name: text('name').notNull(),
  keyHash: text('key_hash').notNull().unique(),
  prefix: text('prefix').notNull(),
  scopesJson: text('scopes_json').notNull(),
  rateLimit: integer('rate_limit').notNull().default(1000),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const supportRequests = pgTable('support_requests', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  actorId: text('actor_id').notNull(),
  subject: text('subject').notNull(),
  details: text('details').notNull(),
  status: text('status').notNull().default('open'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const kvState = pgTable('kv_state', {
  key: text('state_key').primaryKey(),
  valueJson: text('value_json').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const telemetrySamples = pgTable('telemetry_samples', {
  id: text('id').primaryKey(),
  deploymentId: text('deployment_id').notNull(),
  recordedAt: text('recorded_at').notNull(),
  ok: boolean('ok').notNull(),
  latencyMs: integer('latency_ms').notNull(),
  errorRatePct: integer('error_rate_pct').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const telemetryAlerts = pgTable('telemetry_alerts', {
  id: text('id').primaryKey(),
  deploymentId: text('deployment_id').notNull(),
  severity: text('severity').notNull(),
  rule: text('rule').notNull(),
  message: text('message').notNull(),
  raisedAt: text('raised_at').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const workspaceInvites = pgTable('workspace_invites', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  email: text('email').notNull(),
  role: text('role').notNull(),
  status: text('status').notNull().default('pending'),
  acceptedBy: text('accepted_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const workspaceRoles = pgTable('workspace_roles', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  name: text('name').notNull(),
  scopesJson: text('scopes_json').notNull().default('[]'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const workspaceSettings = pgTable('workspace_settings', {
  workspaceId: text('workspace_id').primaryKey(),
  settingsJson: text('settings_json').notNull().default('{}'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const projectDrafts = pgTable('project_drafts', {
  projectId: text('project_id').primaryKey(),
  draftJson: text('draft_json'),
  logicJson: text('logic_json').notNull().default('[]'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});

export const paymentMethods = pgTable('payment_methods', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  brand: text('brand').notNull(),
  last4: text('last4').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  rowVersion: integer('row_version').notNull().default(1),
});
