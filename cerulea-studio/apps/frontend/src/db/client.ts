// apps/frontend/src/db/client.ts
import '@/env';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema';

const dbFile = process.env.SQLITE_PATH
  ? path.resolve(process.cwd(), process.env.SQLITE_PATH)
  : path.join(process.cwd(), '.data', 'cerulea.sqlite');

fs.mkdirSync(path.dirname(dbFile), { recursive: true });

const sqlite = new Database(dbFile);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY,
    userId TEXT,
    name TEXT NOT NULL,
    slug TEXT,
    createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  );

  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT,
    description TEXT,
    projectType TEXT NOT NULL,
    workspaceId TEXT,
    userId TEXT NOT NULL,
    selectedTemplateIds TEXT,
    blueprint TEXT,
    graph TEXT,
    schemaJson TEXT,
    logicJson TEXT,
    economics TEXT,
    legacyMode TEXT DEFAULT 'none',
    status TEXT DEFAULT 'draft',
    createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updatedAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  );
  CREATE INDEX IF NOT EXISTS idx_projects_userid ON projects(userId);
  CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    hashedPassword TEXT,
    name TEXT,
    isTestAccount INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updatedAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  );

  CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY,
    userId TEXT NOT NULL,
    displayName TEXT,
    avatarUrl TEXT,
    company TEXT,
    role TEXT,
    createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  );

  CREATE TABLE IF NOT EXISTS verificationTokens (
    id TEXT PRIMARY KEY,
    identifier TEXT NOT NULL,
    token TEXT NOT NULL,
    expiresAt TEXT NOT NULL,
    createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  );
  CREATE INDEX IF NOT EXISTS idx_verificationtokens_identifier ON verificationTokens(identifier);

  CREATE TABLE IF NOT EXISTS drafts (
    id TEXT PRIMARY KEY,
    projectId TEXT NOT NULL,
    data TEXT,
    createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updatedAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  );
  CREATE INDEX IF NOT EXISTS idx_drafts_projectid ON drafts(projectId);

  CREATE TABLE IF NOT EXISTS aiThreads (
    id TEXT PRIMARY KEY,
    userId TEXT,
    projectId TEXT,
    title TEXT,
    createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updatedAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  );
  CREATE INDEX IF NOT EXISTS idx_aithreads_userid ON aiThreads(userId);
  CREATE INDEX IF NOT EXISTS idx_aithreads_projectid ON aiThreads(projectId);

  CREATE TABLE IF NOT EXISTS aiMessages (
    id TEXT PRIMARY KEY,
    threadId TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    meta TEXT,
    createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  );
  CREATE INDEX IF NOT EXISTS idx_aimessages_threadid ON aiMessages(threadId);

  CREATE TABLE IF NOT EXISTS subscriptions (
    id TEXT PRIMARY KEY,
    userId TEXT NOT NULL,
    division TEXT NOT NULL DEFAULT 'dapp',
    plan TEXT NOT NULL DEFAULT 'free',
    stripeCustomerId TEXT,
    stripeSubscriptionId TEXT,
    status TEXT NOT NULL DEFAULT 'inactive',
    currentPeriodEnd TEXT,
    lastWebhookEventId TEXT,
    stripeTierSubscriptionItemId TEXT,
    cancelAtPeriodEnd INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updatedAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  );
  CREATE INDEX IF NOT EXISTS idx_subscriptions_userid ON subscriptions(userId);
  CREATE INDEX IF NOT EXISTS idx_subscriptions_user_division ON subscriptions(userId, division);

  CREATE TABLE IF NOT EXISTS subscriptionAddons (
    id TEXT PRIMARY KEY,
    subscriptionId TEXT NOT NULL,
    addonId TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    stripeSubscriptionItemId TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updatedAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  );
  CREATE INDEX IF NOT EXISTS idx_subscriptionaddons_subscriptionid ON subscriptionAddons(subscriptionId);

  CREATE TABLE IF NOT EXISTS billingOneTimePurchases (
    id TEXT PRIMARY KEY,
    subscriptionId TEXT,
    userId TEXT NOT NULL,
    kind TEXT NOT NULL,
    addonId TEXT,
    stripeCheckoutSessionId TEXT,
    amountCents INTEGER,
    status TEXT NOT NULL DEFAULT 'pending',
    createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updatedAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  );

  CREATE TABLE IF NOT EXISTS provisioningLog (
    id TEXT PRIMARY KEY,
    subscriptionId TEXT NOT NULL,
    actionKey TEXT NOT NULL,
    payload TEXT,
    status TEXT NOT NULL DEFAULT 'queued',
    stripeEventId TEXT,
    createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  );

  CREATE TABLE IF NOT EXISTS smartContracts (
    id TEXT PRIMARY KEY,
    projectId TEXT NOT NULL,
    name TEXT NOT NULL,
    contractType TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    description TEXT,
    whyItExists TEXT,
    ifDisabled TEXT,
    abi TEXT,
    bytecode TEXT,
    dependencies TEXT,
    stepSources TEXT,
    source TEXT DEFAULT 'module',
    createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updatedAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  );
  CREATE INDEX IF NOT EXISTS idx_smartcontracts_projectid ON smartContracts(projectId);

  CREATE TABLE IF NOT EXISTS snapshots (
    id TEXT PRIMARY KEY,
    projectId TEXT NOT NULL,
    userId TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    stateData TEXT,
    status TEXT NOT NULL DEFAULT 'ready',
    createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updatedAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  );
  CREATE INDEX IF NOT EXISTS idx_snapshots_projectid ON snapshots(projectId);

  CREATE TABLE IF NOT EXISTS apiKeys (
    id TEXT PRIMARY KEY,
    userId TEXT NOT NULL,
    keyHash TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    lastUsedAt TEXT,
    createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  );
  CREATE INDEX IF NOT EXISTS idx_apikeys_userid ON apiKeys(userId);

  CREATE TABLE IF NOT EXISTS userPlanSelections (
    id TEXT PRIMARY KEY,
    userId TEXT NOT NULL,
    selectedPlan TEXT NOT NULL,
    selectedAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  );

  CREATE TABLE IF NOT EXISTS auditLogs (
    id TEXT PRIMARY KEY,
    userId TEXT,
    actorEmail TEXT,
    actorType TEXT DEFAULT 'user',
    action TEXT NOT NULL,
    resource TEXT,
    resourceId TEXT,
    metadata TEXT,
    ip TEXT,
    status TEXT NOT NULL DEFAULT 'success',
    createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  );
`);

export const db = drizzle(sqlite, { schema });
export { schema };
