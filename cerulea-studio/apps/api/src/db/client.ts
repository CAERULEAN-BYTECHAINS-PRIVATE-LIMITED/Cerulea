import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from './schema';

const DEFAULT_DATABASE_URL = 'postgresql://cerulea:cerulea@127.0.0.1:5432/cerulea';

export function getDatabaseUrl(): string {
  return process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL;
}

let _pool: Pool | null = null;
let _db: ReturnType<typeof drizzle<typeof schema>> | null = null;

export function getPool(): Pool {
  if (!_pool) throw new Error('Database not initialised — call await initDb() first');
  return _pool;
}

export function getDb() {
  if (!_db) throw new Error('Database not initialised — call await initDb() first');
  return _db;
}

export async function initDb(): Promise<void> {
  const connectionString = getDatabaseUrl();
  const pool = new Pool({
    connectionString,
    max: Number(process.env.PG_POOL_MAX ?? 20),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

  // Fail fast if PostgreSQL is unreachable
  await pool.query('SELECT 1');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS blocks (
      id              SERIAL PRIMARY KEY,
      chain           TEXT    NOT NULL,
      number          INTEGER NOT NULL,
      hash            TEXT    NOT NULL,
      parent_hash     TEXT    NOT NULL DEFAULT '',
      state_root      TEXT    NOT NULL DEFAULT '',
      extrinsics_root TEXT    NOT NULL DEFAULT '',
      timestamp_ms    BIGINT  NOT NULL DEFAULT 0,
      author          TEXT,
      tx_count        INTEGER NOT NULL DEFAULT 0,
      block_time_ms   INTEGER,
      weight          TEXT,
      size_bytes      INTEGER,
      events_count    INTEGER NOT NULL DEFAULT 0,
      UNIQUE(chain, number),
      UNIQUE(chain, hash)
    );

    CREATE TABLE IF NOT EXISTS extrinsics (
      id             SERIAL PRIMARY KEY,
      chain          TEXT    NOT NULL,
      hash           TEXT    NOT NULL,
      block_number   INTEGER NOT NULL,
      block_hash     TEXT    NOT NULL,
      index_in_block INTEGER NOT NULL DEFAULT 0,
      timestamp_ms   BIGINT  NOT NULL DEFAULT 0,
      from_address   TEXT,
      to_address     TEXT,
      value          TEXT    NOT NULL DEFAULT '0',
      fee            TEXT    NOT NULL DEFAULT '0',
      status         TEXT    NOT NULL DEFAULT 'pending',
      section        TEXT    NOT NULL DEFAULT '',
      method         TEXT    NOT NULL DEFAULT '',
      nonce          INTEGER,
      call_data      TEXT,
      decoded_call   TEXT,
      events_json    TEXT,
      UNIQUE(chain, hash)
    );
    CREATE INDEX IF NOT EXISTS extrinsics_chain_block_idx  ON extrinsics(chain, block_number);
    CREATE INDEX IF NOT EXISTS extrinsics_chain_from_idx   ON extrinsics(chain, from_address);
    CREATE INDEX IF NOT EXISTS extrinsics_chain_to_idx     ON extrinsics(chain, to_address);
    CREATE INDEX IF NOT EXISTS extrinsics_chain_status_idx ON extrinsics(chain, status);

    CREATE TABLE IF NOT EXISTS accounts (
      id               SERIAL PRIMARY KEY,
      chain            TEXT    NOT NULL,
      address          TEXT    NOT NULL,
      evm_address      TEXT,
      free_balance     TEXT    NOT NULL DEFAULT '0',
      reserved_balance TEXT    NOT NULL DEFAULT '0',
      nonce            INTEGER NOT NULL DEFAULT 0,
      is_contract      BOOLEAN NOT NULL DEFAULT false,
      last_seen_block  INTEGER,
      updated_at       BIGINT,
      UNIQUE(chain, address)
    );

    CREATE TABLE IF NOT EXISTS validators (
      id              SERIAL PRIMARY KEY,
      chain           TEXT             NOT NULL,
      address         TEXT             NOT NULL,
      identity        TEXT,
      commission      DOUBLE PRECISION NOT NULL DEFAULT 0,
      total_stake     TEXT             NOT NULL DEFAULT '0',
      own_stake       TEXT             NOT NULL DEFAULT '0',
      blocks_produced INTEGER          NOT NULL DEFAULT 0,
      uptime_pct      DOUBLE PRECISION NOT NULL DEFAULT 100,
      is_active       BOOLEAN          NOT NULL DEFAULT false,
      is_elected      BOOLEAN          NOT NULL DEFAULT false,
      updated_at      BIGINT,
      UNIQUE(chain, address)
    );

    CREATE TABLE IF NOT EXISTS contracts (
      id               SERIAL PRIMARY KEY,
      chain            TEXT    NOT NULL,
      address          TEXT    NOT NULL,
      deployer_address TEXT,
      deploy_tx_hash   TEXT,
      deploy_block     INTEGER,
      bytecode         TEXT,
      abi              TEXT,
      is_verified      BOOLEAN NOT NULL DEFAULT false,
      source_code      TEXT,
      compiler_version TEXT,
      contract_name    TEXT,
      updated_at       BIGINT,
      UNIQUE(chain, address)
    );

    CREATE TABLE IF NOT EXISTS project_modules (
      id          SERIAL PRIMARY KEY,
      project_id  TEXT   NOT NULL,
      module_id   TEXT   NOT NULL,
      rust_crate  TEXT   NOT NULL,
      division    TEXT   NOT NULL,
      category    TEXT   NOT NULL,
      params_json TEXT   NOT NULL DEFAULT '{}',
      status      TEXT   NOT NULL DEFAULT 'installed',
      created_at  BIGINT NOT NULL,
      updated_at  BIGINT NOT NULL,
      UNIQUE(project_id, module_id)
    );
    CREATE INDEX IF NOT EXISTS project_modules_proj_idx ON project_modules(project_id);

    CREATE TABLE IF NOT EXISTS module_state_records (
      id         SERIAL PRIMARY KEY,
      project_id TEXT   NOT NULL,
      module_id  TEXT   NOT NULL,
      collection TEXT   NOT NULL,
      record_id  TEXT   NOT NULL,
      data_json  TEXT   NOT NULL,
      actor      TEXT   NOT NULL DEFAULT 'system',
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      UNIQUE(project_id, module_id, collection, record_id)
    );
    CREATE INDEX IF NOT EXISTS module_state_proj_mod_col_idx ON module_state_records(project_id, module_id, collection);

    CREATE TABLE IF NOT EXISTS module_events (
      id           SERIAL PRIMARY KEY,
      project_id   TEXT   NOT NULL,
      module_id    TEXT   NOT NULL,
      action       TEXT   NOT NULL,
      actor        TEXT   NOT NULL DEFAULT 'system',
      payload_json TEXT   NOT NULL DEFAULT '{}',
      created_at   BIGINT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS module_events_proj_mod_idx ON module_events(project_id, module_id);

    CREATE TABLE IF NOT EXISTS deployments (
      id             SERIAL PRIMARY KEY,
      deployment_id  TEXT   NOT NULL UNIQUE,
      project_id     TEXT   NOT NULL,
      blueprint_hash TEXT   NOT NULL,
      manifest_hash  TEXT   NOT NULL,
      blueprint_json TEXT   NOT NULL,
      manifest_json  TEXT   NOT NULL,
      substrate      TEXT   NOT NULL DEFAULT 'native',
      status         TEXT   NOT NULL DEFAULT 'active',
      created_at     BIGINT NOT NULL,
      updated_at     BIGINT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS deployments_project_id_idx ON deployments(project_id);

    CREATE TABLE IF NOT EXISTS surface_records (
      id            SERIAL PRIMARY KEY,
      deployment_id TEXT   NOT NULL,
      collection    TEXT   NOT NULL,
      record_key    TEXT   NOT NULL,
      record_hash   TEXT   NOT NULL,
      data_json     TEXT   NOT NULL,
      actor         TEXT   NOT NULL DEFAULT 'system',
      created_at    BIGINT NOT NULL,
      updated_at    BIGINT NOT NULL,
      UNIQUE(deployment_id, collection, record_key)
    );
    CREATE INDEX IF NOT EXISTS surface_records_deploy_col_idx ON surface_records(deployment_id, collection);

    CREATE TABLE IF NOT EXISTS managed_chains (
      deployment_id   TEXT    PRIMARY KEY,
      project_id      TEXT    NOT NULL,
      target_mode     TEXT    NOT NULL DEFAULT 'local_private',
      chain_spec      TEXT    NOT NULL DEFAULT 'dev',
      chain_id        TEXT    NOT NULL,
      dcf_profile     TEXT    NOT NULL DEFAULT 'DCF',
      region          TEXT    NOT NULL DEFAULT 'local',
      rpc_url         TEXT    NOT NULL,
      rpc_port        INTEGER NOT NULL,
      p2p_port        INTEGER NOT NULL,
      base_path       TEXT    NOT NULL,
      genesis_path    TEXT    NOT NULL DEFAULT '',
      genesis_hash    TEXT    NOT NULL DEFAULT '',
      pids_json       TEXT    NOT NULL DEFAULT '[]',
      validator_count INTEGER NOT NULL DEFAULT 1,
      status          TEXT    NOT NULL DEFAULT 'provisioning',
      created_at      BIGINT  NOT NULL,
      updated_at      BIGINT  NOT NULL
    );
    CREATE INDEX IF NOT EXISTS managed_chains_project_idx ON managed_chains(project_id);

    CREATE TABLE IF NOT EXISTS deployment_runs (
      deployment_id       TEXT   PRIMARY KEY,
      project_id          TEXT   NOT NULL,
      status              TEXT   NOT NULL DEFAULT 'running',
      target_mode         TEXT   NOT NULL DEFAULT 'existing_network',
      actor               TEXT   NOT NULL DEFAULT 'system',
      blueprint_hash      TEXT   NOT NULL DEFAULT '',
      manifest_hash       TEXT   NOT NULL DEFAULT '',
      chain_deployment_id TEXT   NOT NULL DEFAULT '',
      rpc_url             TEXT   NOT NULL DEFAULT '',
      health_json         TEXT   NOT NULL DEFAULT '{}',
      logs_json           TEXT   NOT NULL DEFAULT '[]',
      started_at          BIGINT NOT NULL,
      ended_at            BIGINT
    );
    CREATE INDEX IF NOT EXISTS deployment_runs_project_idx ON deployment_runs(project_id);

    CREATE TABLE IF NOT EXISTS deployment_stages (
      id            SERIAL PRIMARY KEY,
      deployment_id TEXT    NOT NULL,
      stage_number  INTEGER NOT NULL,
      name          TEXT    NOT NULL,
      status        TEXT    NOT NULL DEFAULT 'pending',
      started_at    BIGINT,
      ended_at      BIGINT,
      detail        TEXT    NOT NULL DEFAULT '',
      error         TEXT,
      UNIQUE(deployment_id, stage_number)
    );

    CREATE TABLE IF NOT EXISTS access_keys (
      id                 TEXT    PRIMARY KEY,
      project_id         TEXT,
      owner_id           TEXT    NOT NULL,
      name               TEXT    NOT NULL,
      key_prefix         TEXT    NOT NULL,
      key_hash           TEXT    NOT NULL UNIQUE,
      scopes_json        TEXT    NOT NULL DEFAULT '["*"]',
      rate_limit_per_min INTEGER NOT NULL DEFAULT 120,
      expires_at         BIGINT,
      revoked_at         BIGINT,
      usage_count        INTEGER NOT NULL DEFAULT 0,
      last_used_at       BIGINT,
      created_at         BIGINT  NOT NULL,
      updated_at         BIGINT  NOT NULL
    );
    CREATE INDEX IF NOT EXISTS access_keys_owner_idx ON access_keys(owner_id);
    CREATE INDEX IF NOT EXISTS access_keys_proj_idx ON access_keys(project_id);

    CREATE TABLE IF NOT EXISTS project_foundations (
      project_id     TEXT   PRIMARY KEY,
      name           TEXT   NOT NULL DEFAULT '',
      description    TEXT   NOT NULL DEFAULT '',
      division       TEXT   NOT NULL DEFAULT 'dapp',
      project_type   TEXT   NOT NULL DEFAULT 'dapp',
      visibility     TEXT   NOT NULL DEFAULT 'public',
      target_mode    TEXT   NOT NULL DEFAULT 'existing_network',
      legacy_mode    TEXT   NOT NULL DEFAULT 'none',
      templates_json TEXT   NOT NULL DEFAULT '[]',
      chain_json     TEXT   NOT NULL DEFAULT '{}',
      updated_at     BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS project_schemas (
      project_id       TEXT   PRIMARY KEY,
      entities_json    TEXT   NOT NULL DEFAULT '[]',
      roles_json       TEXT   NOT NULL DEFAULT '[]',
      permissions_json TEXT   NOT NULL DEFAULT '[]',
      logic_json       TEXT   NOT NULL DEFAULT '[]',
      summary_json     TEXT   NOT NULL DEFAULT '{}',
      updated_at       BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS project_economics (
      project_id      TEXT   PRIMARY KEY,
      division        TEXT   NOT NULL DEFAULT 'dapp',
      profile_id      TEXT   NOT NULL DEFAULT 'balanced',
      revenue_json    TEXT   NOT NULL DEFAULT '{}',
      payments_json   TEXT   NOT NULL DEFAULT '{}',
      assets_json     TEXT   NOT NULL DEFAULT '{}',
      fees_json       TEXT   NOT NULL DEFAULT '{}',
      compliance_json TEXT   NOT NULL DEFAULT '{}',
      governance_json TEXT   NOT NULL DEFAULT '{}',
      updated_at      BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS project_integrations (
      id             SERIAL PRIMARY KEY,
      project_id     TEXT    NOT NULL,
      integration_id TEXT    NOT NULL,
      category       TEXT    NOT NULL,
      enabled        INTEGER NOT NULL DEFAULT 0,
      environment    TEXT    NOT NULL DEFAULT 'dev',
      settings_json  TEXT    NOT NULL DEFAULT '{}',
      updated_at     BIGINT  NOT NULL,
      UNIQUE(project_id, integration_id)
    );
    CREATE INDEX IF NOT EXISTS project_integrations_proj_idx ON project_integrations(project_id);

    CREATE TABLE IF NOT EXISTS project_secrets (
      id             SERIAL PRIMARY KEY,
      project_id     TEXT   NOT NULL,
      provider       TEXT   NOT NULL,
      ciphertext_b64 TEXT   NOT NULL,
      iv_b64         TEXT   NOT NULL,
      auth_tag_b64   TEXT   NOT NULL,
      last4          TEXT   NOT NULL DEFAULT '',
      updated_at     BIGINT NOT NULL,
      UNIQUE(project_id, provider)
    );
    CREATE INDEX IF NOT EXISTS project_secrets_proj_idx ON project_secrets(project_id);
  `);

  _pool = pool;
  _db = drizzle(pool, { schema });
  const safeUrl = connectionString.replace(/:[^:@]+@/, ':***@');
  console.log(`[db] PostgreSQL ready at ${safeUrl}`);
}

export async function closeDb(): Promise<void> {
  if (_pool) {
    await _pool.end();
    _pool = null;
    _db = null;
  }
}
