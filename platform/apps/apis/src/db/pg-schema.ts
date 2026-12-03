import { pgTable, text, integer, timestamp, boolean } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: text('name').notNull(),
  company: text('company'),
  role: text('role'),
  totpSecret: text('totp_secret').notNull(),
  totpEnabled: boolean('totp_enabled').notNull().default(false),
  totpLastStep: integer('totp_last_step').notNull().default(0),
  recoveryCodesJson: text('recovery_codes_json').notNull(),
  failedAttempts: integer('failed_attempts').notNull().default(0),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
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
