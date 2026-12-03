import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { Pool } from 'pg';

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

  constructor(databaseUrl: string) {
    this.pool = new Pool({ connectionString: databaseUrl });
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
    const res = await this.pool.query('SELECT * FROM users WHERE email = $1 LIMIT 1', [email.toLowerCase()]);
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }

  async findUserById(id: string): Promise<UserRow | null> {
    const res = await this.pool.query('SELECT * FROM users WHERE id = $1 LIMIT 1', [id]);
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }

  async createUser(user: Omit<UserRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<UserRow> {
    const res = await this.pool.query(
      `INSERT INTO users (id, email, password_hash, name, company, role, totp_secret, totp_enabled, totp_last_step, recovery_codes_json, failed_attempts, locked_until)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [
        user.id,
        user.email.toLowerCase(),
        user.passwordHash,
        user.name,
        user.company,
        user.role,
        user.totpSecret,
        user.totpEnabled,
        user.totpLastStep,
        user.recoveryCodesJson,
        user.failedAttempts,
        user.lockedUntil,
      ]
    );
    return mapUser(res.rows[0]);
  }

  async activateUserTotp(userId: string, step: number): Promise<void> {
    await this.pool.query(
      'UPDATE users SET totp_enabled = TRUE, totp_last_step = $2, updated_at = NOW(), row_version = row_version + 1 WHERE id = $1',
      [userId, step]
    );
  }

  async recordFailedLogin(userId: string, maxAttempts: number, lockMinutes: number): Promise<void> {
    await this.pool.query(
      `UPDATE users
       SET failed_attempts = failed_attempts + 1,
           locked_until = CASE WHEN failed_attempts + 1 >= $2 THEN NOW() + ($3 || ' minutes')::INTERVAL ELSE locked_until END,
           updated_at = NOW(),
           row_version = row_version + 1
       WHERE id = $1`,
      [userId, maxAttempts, lockMinutes]
    );
  }

  async resetFailedLogin(userId: string, step?: number): Promise<void> {
    await this.pool.query(
      `UPDATE users
       SET failed_attempts = 0,
           locked_until = NULL,
           totp_last_step = COALESCE($2, totp_last_step),
           updated_at = NOW(),
           row_version = row_version + 1
       WHERE id = $1`,
      [userId, step ?? null]
    );
  }

  async updateUserProfile(userId: string, patch: { name?: string; company?: string | null; role?: string | null }): Promise<UserRow | null> {
    const res = await this.pool.query(
      `UPDATE users
       SET name = COALESCE($2, name),
           company = COALESCE($3, company),
           role = COALESCE($4, role),
           updated_at = NOW(),
           row_version = row_version + 1
       WHERE id = $1 RETURNING *`,
      [userId, patch.name ?? null, patch.company ?? null, patch.role ?? null]
    );
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }

  async updateUserPassword(userId: string, newPasswordHash: string): Promise<void> {
    await this.pool.query(
      'UPDATE users SET password_hash = $2, updated_at = NOW(), row_version = row_version + 1 WHERE id = $1',
      [userId, newPasswordHash]
    );
  }

  async deleteUser(userId: string): Promise<void> {
    await this.pool.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
    await this.pool.query('DELETE FROM users WHERE id = $1', [userId]);
  }

  async createSession(s: Omit<SessionRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<SessionRow> {
    const res = await this.pool.query(
      `INSERT INTO sessions (id, user_id, family_id, refresh_token_hash, device_hash, network_group, rotation_count, expires_at, revoked_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [s.id, s.userId, s.familyId, s.refreshTokenHash, s.deviceHash, s.networkGroup, s.rotationCount, s.expiresAt, s.revokedAt]
    );
    return mapSession(res.rows[0]);
  }

  async findSessionById(id: string): Promise<SessionRow | null> {
    const res = await this.pool.query('SELECT * FROM sessions WHERE id = $1 LIMIT 1', [id]);
    return res.rows[0] ? mapSession(res.rows[0]) : null;
  }

  async findSessionByRefreshHash(hash: string): Promise<SessionRow | null> {
    const res = await this.pool.query('SELECT * FROM sessions WHERE refresh_token_hash = $1 LIMIT 1', [hash]);
    return res.rows[0] ? mapSession(res.rows[0]) : null;
  }

  async listUserSessions(userId: string): Promise<SessionRow[]> {
    const res = await this.pool.query('SELECT * FROM sessions WHERE user_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC', [userId]);
    return res.rows.map(mapSession);
  }

  async rotateSession(sessionId: string, newRefreshHash: string, newExpiresAt: string): Promise<SessionRow | null> {
    const res = await this.pool.query(
      `UPDATE sessions
       SET refresh_token_hash = $2, expires_at = $3, rotation_count = rotation_count + 1, updated_at = NOW(), row_version = row_version + 1
       WHERE id = $1 AND revoked_at IS NULL RETURNING *`,
      [sessionId, newRefreshHash, newExpiresAt]
    );
    return res.rows[0] ? mapSession(res.rows[0]) : null;
  }

  async revokeSession(sessionId: string): Promise<void> {
    await this.pool.query('UPDATE sessions SET revoked_at = NOW(), updated_at = NOW(), row_version = row_version + 1 WHERE id = $1', [sessionId]);
  }

  async revokeAllUserSessions(userId: string): Promise<void> {
    await this.pool.query('UPDATE sessions SET revoked_at = NOW(), updated_at = NOW(), row_version = row_version + 1 WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
  }

  async listWorkspacesForUser(userId: string, division?: Division): Promise<WorkspaceRow[]> {
    const res = division
      ? await this.pool.query('SELECT * FROM workspaces WHERE owner_id = $1 AND division = $2 ORDER BY created_at ASC', [userId, division])
      : await this.pool.query('SELECT * FROM workspaces WHERE owner_id = $1 ORDER BY created_at ASC', [userId]);
    return res.rows.map(mapWorkspace);
  }

  async findWorkspaceById(id: string): Promise<WorkspaceRow | null> {
    const res = await this.pool.query('SELECT * FROM workspaces WHERE id = $1 LIMIT 1', [id]);
    return res.rows[0] ? mapWorkspace(res.rows[0]) : null;
  }

  async findWorkspaceForDivision(ownerId: string, division: Division): Promise<WorkspaceRow | null> {
    const res = await this.pool.query('SELECT * FROM workspaces WHERE owner_id = $1 AND division = $2 LIMIT 1', [ownerId, division]);
    return res.rows[0] ? mapWorkspace(res.rows[0]) : null;
  }

  async createWorkspace(ws: Omit<WorkspaceRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<WorkspaceRow> {
    const res = await this.pool.query(
      'INSERT INTO workspaces (id, owner_id, name, slug, division, tier, state) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',
      [ws.id, ws.ownerId, ws.name, ws.slug, ws.division, ws.tier, ws.state]
    );
    return mapWorkspace(res.rows[0]);
  }

  async listProjectsForUser(userId: string, division?: Division): Promise<ProjectRow[]> {
    const res = division
      ? await this.pool.query('SELECT * FROM projects WHERE user_id = $1 AND division = $2 ORDER BY updated_at DESC', [userId, division])
      : await this.pool.query('SELECT * FROM projects WHERE user_id = $1 ORDER BY updated_at DESC', [userId]);
    return res.rows.map(mapProject);
  }

  async findProjectById(id: string): Promise<ProjectRow | null> {
    const res = await this.pool.query('SELECT * FROM projects WHERE id = $1 LIMIT 1', [id]);
    return res.rows[0] ? mapProject(res.rows[0]) : null;
  }

  async createProject(p: Omit<ProjectRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<ProjectRow> {
    const res = await this.pool.query(
      `INSERT INTO projects (id, workspace_id, user_id, division, name, slug, description, project_type, status, blueprint_json, blueprint_hash, blueprint_version, build_state_json)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [p.id, p.workspaceId, p.userId, p.division, p.name, p.slug, p.description, p.projectType, p.status, p.blueprintJson, p.blueprintHash, p.blueprintVersion, p.buildStateJson]
    );
    return mapProject(res.rows[0]);
  }

  async updateProjectBlueprint(
    projectId: string,
    expectedVersion: number,
    blueprintJson: string,
    blueprintHash: string
  ): Promise<{ updated: boolean; currentVersion: number; project: ProjectRow | null }> {
    const res = await this.pool.query(
      `UPDATE projects
       SET blueprint_json = $3, blueprint_hash = $4, blueprint_version = blueprint_version + 1, updated_at = NOW(), row_version = row_version + 1
       WHERE id = $1 AND blueprint_version = $2 RETURNING *`,
      [projectId, expectedVersion, blueprintJson, blueprintHash]
    );
    if (res.rows[0]) {
      const p = mapProject(res.rows[0]);
      return { updated: true, currentVersion: p.blueprintVersion, project: p };
    }
    const current = await this.findProjectById(projectId);
    return { updated: false, currentVersion: current?.blueprintVersion ?? 0, project: current };
  }

  async updateProjectBuildState(projectId: string, buildStateJson: string, status?: string): Promise<ProjectRow | null> {
    const res = await this.pool.query(
      `UPDATE projects
       SET build_state_json = $2, status = COALESCE($3, status), updated_at = NOW(), row_version = row_version + 1
       WHERE id = $1 RETURNING *`,
      [projectId, buildStateJson, status ?? null]
    );
    return res.rows[0] ? mapProject(res.rows[0]) : null;
  }

  async listCheckpoints(projectId: string): Promise<CheckpointRow[]> {
    const res = await this.pool.query('SELECT * FROM checkpoints WHERE project_id = $1 ORDER BY created_at DESC', [projectId]);
    return res.rows.map(mapCheckpoint);
  }

  async findCheckpointById(id: string): Promise<CheckpointRow | null> {
    const res = await this.pool.query('SELECT * FROM checkpoints WHERE id = $1 LIMIT 1', [id]);
    return res.rows[0] ? mapCheckpoint(res.rows[0]) : null;
  }

  async createCheckpoint(cp: Omit<CheckpointRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<CheckpointRow> {
    const res = await this.pool.query(
      `INSERT INTO checkpoints (id, project_id, content_address, blueprint_json, patch_json, cause, author_id, author_kind, label)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [cp.id, cp.projectId, cp.contentAddress, cp.blueprintJson, cp.patchJson, cp.cause, cp.authorId, cp.authorKind, cp.label]
    );
    return mapCheckpoint(res.rows[0]);
  }

  async renameCheckpoint(id: string, label: string): Promise<CheckpointRow | null> {
    const res = await this.pool.query(
      'UPDATE checkpoints SET label = $2, updated_at = NOW(), row_version = row_version + 1 WHERE id = $1 RETURNING *',
      [id, label]
    );
    return res.rows[0] ? mapCheckpoint(res.rows[0]) : null;
  }

  async listDeployments(projectId?: string): Promise<DeploymentRow[]> {
    const res = projectId
      ? await this.pool.query('SELECT * FROM deployments WHERE project_id = $1 ORDER BY created_at DESC', [projectId])
      : await this.pool.query('SELECT * FROM deployments ORDER BY created_at DESC');
    return res.rows.map(mapDeployment);
  }

  async findDeploymentById(id: string): Promise<DeploymentRow | null> {
    const res = await this.pool.query('SELECT * FROM deployments WHERE id = $1 LIMIT 1', [id]);
    return res.rows[0] ? mapDeployment(res.rows[0]) : null;
  }

  async createDeployment(dep: Omit<DeploymentRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<DeploymentRow> {
    const res = await this.pool.query(
      `INSERT INTO deployments (id, project_id, workspace_id, actor_id, blueprint_hash, manifest_json, target, status, stages_json, live_address, duration_ms)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [dep.id, dep.projectId, dep.workspaceId, dep.actorId, dep.blueprintHash, dep.manifestJson, dep.target, dep.status, dep.stagesJson, dep.liveAddress, dep.durationMs]
    );
    return mapDeployment(res.rows[0]);
  }

  async updateDeployment(
    id: string,
    patch: { status: string; stagesJson: string; liveAddress?: string | null; durationMs?: number | null }
  ): Promise<DeploymentRow | null> {
    const res = await this.pool.query(
      `UPDATE deployments
       SET status = $2, stages_json = $3, live_address = COALESCE($4, live_address), duration_ms = COALESCE($5, duration_ms), updated_at = NOW(), row_version = row_version + 1
       WHERE id = $1 RETURNING *`,
      [id, patch.status, patch.stagesJson, patch.liveAddress ?? null, patch.durationMs ?? null]
    );
    return res.rows[0] ? mapDeployment(res.rows[0]) : null;
  }

  async writeAuditEvent(ev: Omit<AuditEventRow, 'createdAt' | 'updatedAt' | 'rowVersion'>): Promise<AuditEventRow> {
    const res = await this.pool.query(
      `INSERT INTO audit_events (id, actor_id, workspace_id, project_id, action, outcome, network_address, details_json)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [ev.id, ev.actorId, ev.workspaceId, ev.projectId, ev.action, ev.outcome, ev.networkAddress, ev.detailsJson]
    );
    return mapAudit(res.rows[0]);
  }

  async listAuditEvents(limit = 100): Promise<AuditEventRow[]> {
    const res = await this.pool.query('SELECT * FROM audit_events ORDER BY created_at DESC LIMIT $1', [limit]);
    return res.rows.map(mapAudit);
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
}

export function createStore(databaseUrl: string | null, localDataDir: string): ApisStore {
  if (databaseUrl) {
    return new PgApisStore(databaseUrl);
  }
  const dbFile = localDataDir === ':memory:' ? ':memory:' : path.join(localDataDir, 'cerulea-apis.sqlite');
  return new SqliteApisStore(dbFile);
}
