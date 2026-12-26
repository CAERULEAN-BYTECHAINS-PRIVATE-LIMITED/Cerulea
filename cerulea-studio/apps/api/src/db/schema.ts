import { sqliteTable, text, integer, real, uniqueIndex, index } from 'drizzle-orm/sqlite-core';

// ── Blocks ────────────────────────────────────────────────────────────────────
export const blocks = sqliteTable(
  'blocks',
  {
    id:             integer('id').primaryKey({ autoIncrement: true }),
    chain:          text('chain').notNull(),
    number:         integer('number').notNull(),
    hash:           text('hash').notNull(),
    parentHash:     text('parent_hash').notNull().default(''),
    stateRoot:      text('state_root').notNull().default(''),
    extrinsicsRoot: text('extrinsics_root').notNull().default(''),
    timestampMs:    integer('timestamp_ms').notNull().default(0),
    author:         text('author'),
    txCount:        integer('tx_count').notNull().default(0),
    blockTimeMs:    integer('block_time_ms'),
    weight:         text('weight'),
    sizeBytes:      integer('size_bytes'),
    eventsCount:    integer('events_count').notNull().default(0),
  },
  (t) => ({
    uniqChainNumber: uniqueIndex('blocks_chain_number_uniq').on(t.chain, t.number),
    uniqChainHash:   uniqueIndex('blocks_chain_hash_uniq').on(t.chain, t.hash),
  })
);

// ── Extrinsics ────────────────────────────────────────────────────────────────
export const extrinsics = sqliteTable(
  'extrinsics',
  {
    id:           integer('id').primaryKey({ autoIncrement: true }),
    chain:        text('chain').notNull(),
    hash:         text('hash').notNull(),
    blockNumber:  integer('block_number').notNull(),
    blockHash:    text('block_hash').notNull(),
    indexInBlock: integer('index_in_block').notNull().default(0),
    timestampMs:  integer('timestamp_ms').notNull().default(0),
    fromAddress:  text('from_address'),
    toAddress:    text('to_address'),
    value:        text('value').notNull().default('0'),
    fee:          text('fee').notNull().default('0'),
    status:       text('status').notNull().default('pending'), // success | failed | pending
    section:      text('section').notNull().default(''),
    method:       text('method').notNull().default(''),
    nonce:        integer('nonce'),
    callData:     text('call_data'),
    decodedCall:  text('decoded_call'),  // JSON string
    eventsJson:   text('events_json'),   // JSON string
  },
  (t) => ({
    uniqChainHash:   uniqueIndex('extrinsics_chain_hash_uniq').on(t.chain, t.hash),
    idxChainBlock:   index('extrinsics_chain_block_idx').on(t.chain, t.blockNumber),
    idxChainFrom:    index('extrinsics_chain_from_idx').on(t.chain, t.fromAddress),
    idxChainTo:      index('extrinsics_chain_to_idx').on(t.chain, t.toAddress),
    idxChainStatus:  index('extrinsics_chain_status_idx').on(t.chain, t.status),
  })
);

// ── Accounts ──────────────────────────────────────────────────────────────────
export const accounts = sqliteTable(
  'accounts',
  {
    id:              integer('id').primaryKey({ autoIncrement: true }),
    chain:           text('chain').notNull(),
    address:         text('address').notNull(),
    evmAddress:      text('evm_address'),
    freeBalance:     text('free_balance').notNull().default('0'),
    reservedBalance: text('reserved_balance').notNull().default('0'),
    nonce:           integer('nonce').notNull().default(0),
    isContract:      integer('is_contract', { mode: 'boolean' }).notNull().default(false),
    lastSeenBlock:   integer('last_seen_block'),
    updatedAt:       integer('updated_at'),
  },
  (t) => ({
    uniqChainAddr: uniqueIndex('accounts_chain_address_uniq').on(t.chain, t.address),
  })
);

// ── Validators ────────────────────────────────────────────────────────────────
export const validators = sqliteTable(
  'validators',
  {
    id:             integer('id').primaryKey({ autoIncrement: true }),
    chain:          text('chain').notNull(),
    address:        text('address').notNull(),
    identity:       text('identity'),
    commission:     real('commission').notNull().default(0),
    totalStake:     text('total_stake').notNull().default('0'),
    ownStake:       text('own_stake').notNull().default('0'),
    blocksProduced: integer('blocks_produced').notNull().default(0),
    uptimePct:      real('uptime_pct').notNull().default(100),
    isActive:       integer('is_active', { mode: 'boolean' }).notNull().default(false),
    isElected:      integer('is_elected', { mode: 'boolean' }).notNull().default(false),
    updatedAt:      integer('updated_at'),
  },
  (t) => ({
    uniqChainAddr: uniqueIndex('validators_chain_address_uniq').on(t.chain, t.address),
  })
);

// ── Contracts ─────────────────────────────────────────────────────────────────
export const contracts = sqliteTable(
  'contracts',
  {
    id:              integer('id').primaryKey({ autoIncrement: true }),
    chain:           text('chain').notNull(),
    address:         text('address').notNull(),
    deployerAddress: text('deployer_address'),
    deployTxHash:    text('deploy_tx_hash'),
    deployBlock:     integer('deploy_block'),
    bytecode:        text('bytecode'),
    abi:             text('abi'),           // JSON string
    isVerified:      integer('is_verified', { mode: 'boolean' }).notNull().default(false),
    sourceCode:      text('source_code'),
    compilerVersion: text('compiler_version'),
    contractName:    text('contract_name'),
    updatedAt:       integer('updated_at'),
  },
  (t) => ({
    uniqChainAddr: uniqueIndex('contracts_chain_address_uniq').on(t.chain, t.address),
  })
);

// ── Installed Project Modules ─────────────────────────────────────────────────
export const projectModules = sqliteTable(
  'project_modules',
  {
    id:         integer('id').primaryKey({ autoIncrement: true }),
    projectId:  text('project_id').notNull(),
    moduleId:   text('module_id').notNull(),
    rustCrate:  text('rust_crate').notNull(),
    division:   text('division').notNull(),
    category:   text('category').notNull(),
    paramsJson: text('params_json').notNull().default('{}'),
    status:     text('status').notNull().default('installed'),
    createdAt:  integer('created_at').notNull(),
    updatedAt:  integer('updated_at').notNull(),
  },
  (t) => ({
    uniqProjMod: uniqueIndex('project_modules_proj_mod_uniq').on(t.projectId, t.moduleId),
    idxProj:     index('project_modules_proj_idx').on(t.projectId),
  })
);

// ── Persistent Module State Records ───────────────────────────────────────────
export const moduleStateRecords = sqliteTable(
  'module_state_records',
  {
    id:         integer('id').primaryKey({ autoIncrement: true }),
    projectId:  text('project_id').notNull(),
    moduleId:   text('module_id').notNull(),
    collection: text('collection').notNull(),
    recordId:   text('record_id').notNull(),
    dataJson:   text('data_json').notNull(),
    actor:      text('actor').notNull().default('system'),
    createdAt:  integer('created_at').notNull(),
    updatedAt:  integer('updated_at').notNull(),
  },
  (t) => ({
    uniqRecord: index('module_state_proj_mod_col_idx').on(t.projectId, t.moduleId, t.collection),
    uniqKey:    uniqueIndex('module_state_record_uniq').on(t.projectId, t.moduleId, t.collection, t.recordId),
  })
);

// ── Append-Only Module Audit Events ───────────────────────────────────────────
export const moduleEvents = sqliteTable(
  'module_events',
  {
    id:          integer('id').primaryKey({ autoIncrement: true }),
    projectId:   text('project_id').notNull(),
    moduleId:    text('module_id').notNull(),
    action:      text('action').notNull(),
    actor:       text('actor').notNull().default('system'),
    payloadJson: text('payload_json').notNull().default('{}'),
    createdAt:   integer('created_at').notNull(),
  },
  (t) => ({
    idxProjMod: index('module_events_proj_mod_idx').on(t.projectId, t.moduleId),
  })
);

// ── Compiled Blueprint Deployments (SRS API-033 / API-037) ───────────────────
export const deployments = sqliteTable(
  'deployments',
  {
    id:            integer('id').primaryKey({ autoIncrement: true }),
    deploymentId:  text('deployment_id').notNull(),
    projectId:     text('project_id').notNull(),
    blueprintHash: text('blueprint_hash').notNull(),
    manifestHash:  text('manifest_hash').notNull(),
    blueprintJson: text('blueprint_json').notNull(),
    manifestJson:  text('manifest_json').notNull(),
    substrate:     text('substrate').notNull().default('native'),
    status:        text('status').notNull().default('active'),
    createdAt:     integer('created_at').notNull(),
    updatedAt:     integer('updated_at').notNull(),
  },
  (t) => ({
    uniqDeploymentId: uniqueIndex('deployments_deployment_id_uniq').on(t.deploymentId),
    idxProjectId:     index('deployments_project_id_idx').on(t.projectId),
  })
);

// ── Generated Surface Collection Records (SRS API-075 / API-080) ─────────────
export const surfaceRecords = sqliteTable(
  'surface_records',
  {
    id:           integer('id').primaryKey({ autoIncrement: true }),
    deploymentId: text('deployment_id').notNull(),
    collection:   text('collection').notNull(),
    recordKey:    text('record_key').notNull(),
    recordHash:   text('record_hash').notNull(),
    dataJson:     text('data_json').notNull(),
    actor:        text('actor').notNull().default('system'),
    createdAt:    integer('created_at').notNull(),
    updatedAt:    integer('updated_at').notNull(),
  },
  (t) => ({
    uniqDeployColKey: uniqueIndex('surface_records_uniq').on(t.deploymentId, t.collection, t.recordKey),
    idxDeployCol:     index('surface_records_deploy_col_idx').on(t.deploymentId, t.collection),
  })
);

export type Block             = typeof blocks.$inferSelect;
export type Extrinsic         = typeof extrinsics.$inferSelect;
export type Account           = typeof accounts.$inferSelect;
export type Validator         = typeof validators.$inferSelect;
export type Contract          = typeof contracts.$inferSelect;
export type ProjectModule     = typeof projectModules.$inferSelect;
export type ModuleStateRecord = typeof moduleStateRecords.$inferSelect;
export type ModuleEvent       = typeof moduleEvents.$inferSelect;
export type Deployment        = typeof deployments.$inferSelect;
export type SurfaceRecord     = typeof surfaceRecords.$inferSelect;
