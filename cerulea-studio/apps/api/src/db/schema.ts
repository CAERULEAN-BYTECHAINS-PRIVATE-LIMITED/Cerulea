import {
  pgTable,
  serial,
  text,
  integer,
  bigint,
  doublePrecision,
  boolean,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

// ── Blocks ────────────────────────────────────────────────────────────────────
export const blocks = pgTable(
  'blocks',
  {
    id:             serial('id').primaryKey(),
    chain:          text('chain').notNull(),
    number:         integer('number').notNull(),
    hash:           text('hash').notNull(),
    parentHash:     text('parent_hash').notNull().default(''),
    stateRoot:      text('state_root').notNull().default(''),
    extrinsicsRoot: text('extrinsics_root').notNull().default(''),
    timestampMs:    bigint('timestamp_ms', { mode: 'number' }).notNull().default(0),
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
export const extrinsics = pgTable(
  'extrinsics',
  {
    id:           serial('id').primaryKey(),
    chain:        text('chain').notNull(),
    hash:         text('hash').notNull(),
    blockNumber:  integer('block_number').notNull(),
    blockHash:    text('block_hash').notNull(),
    indexInBlock: integer('index_in_block').notNull().default(0),
    timestampMs:  bigint('timestamp_ms', { mode: 'number' }).notNull().default(0),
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
    uniqChainHash:  uniqueIndex('extrinsics_chain_hash_uniq').on(t.chain, t.hash),
    idxChainBlock:  index('extrinsics_chain_block_idx').on(t.chain, t.blockNumber),
    idxChainFrom:   index('extrinsics_chain_from_idx').on(t.chain, t.fromAddress),
    idxChainTo:     index('extrinsics_chain_to_idx').on(t.chain, t.toAddress),
    idxChainStatus: index('extrinsics_chain_status_idx').on(t.chain, t.status),
  })
);

// ── Accounts ──────────────────────────────────────────────────────────────────
export const accounts = pgTable(
  'accounts',
  {
    id:              serial('id').primaryKey(),
    chain:           text('chain').notNull(),
    address:         text('address').notNull(),
    evmAddress:      text('evm_address'),
    freeBalance:     text('free_balance').notNull().default('0'),
    reservedBalance: text('reserved_balance').notNull().default('0'),
    nonce:           integer('nonce').notNull().default(0),
    isContract:      boolean('is_contract').notNull().default(false),
    lastSeenBlock:   integer('last_seen_block'),
    updatedAt:       bigint('updated_at', { mode: 'number' }),
  },
  (t) => ({
    uniqChainAddr: uniqueIndex('accounts_chain_address_uniq').on(t.chain, t.address),
  })
);

// ── Validators ────────────────────────────────────────────────────────────────
export const validators = pgTable(
  'validators',
  {
    id:             serial('id').primaryKey(),
    chain:          text('chain').notNull(),
    address:        text('address').notNull(),
    identity:       text('identity'),
    commission:     doublePrecision('commission').notNull().default(0),
    totalStake:     text('total_stake').notNull().default('0'),
    ownStake:       text('own_stake').notNull().default('0'),
    blocksProduced: integer('blocks_produced').notNull().default(0),
    uptimePct:      doublePrecision('uptime_pct').notNull().default(100),
    isActive:       boolean('is_active').notNull().default(false),
    isElected:      boolean('is_elected').notNull().default(false),
    updatedAt:      bigint('updated_at', { mode: 'number' }),
  },
  (t) => ({
    uniqChainAddr: uniqueIndex('validators_chain_address_uniq').on(t.chain, t.address),
  })
);

// ── Contracts ─────────────────────────────────────────────────────────────────
export const contracts = pgTable(
  'contracts',
  {
    id:              serial('id').primaryKey(),
    chain:           text('chain').notNull(),
    address:         text('address').notNull(),
    deployerAddress: text('deployer_address'),
    deployTxHash:    text('deploy_tx_hash'),
    deployBlock:     integer('deploy_block'),
    bytecode:        text('bytecode'),
    abi:             text('abi'),           // JSON string
    isVerified:      boolean('is_verified').notNull().default(false),
    sourceCode:      text('source_code'),
    compilerVersion: text('compiler_version'),
    contractName:    text('contract_name'),
    updatedAt:       bigint('updated_at', { mode: 'number' }),
  },
  (t) => ({
    uniqChainAddr: uniqueIndex('contracts_chain_address_uniq').on(t.chain, t.address),
  })
);

// ── Installed Project Modules ─────────────────────────────────────────────────
export const projectModules = pgTable(
  'project_modules',
  {
    id:         serial('id').primaryKey(),
    projectId:  text('project_id').notNull(),
    moduleId:   text('module_id').notNull(),
    rustCrate:  text('rust_crate').notNull(),
    division:   text('division').notNull(),
    category:   text('category').notNull(),
    paramsJson: text('params_json').notNull().default('{}'),
    status:     text('status').notNull().default('installed'),
    createdAt:  bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt:  bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (t) => ({
    uniqProjMod: uniqueIndex('project_modules_proj_mod_uniq').on(t.projectId, t.moduleId),
    idxProj:     index('project_modules_proj_idx').on(t.projectId),
  })
);

// ── Persistent Module State Records ───────────────────────────────────────────
export const moduleStateRecords = pgTable(
  'module_state_records',
  {
    id:         serial('id').primaryKey(),
    projectId:  text('project_id').notNull(),
    moduleId:   text('module_id').notNull(),
    collection: text('collection').notNull(),
    recordId:   text('record_id').notNull(),
    dataJson:   text('data_json').notNull(),
    actor:      text('actor').notNull().default('system'),
    createdAt:  bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt:  bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (t) => ({
    uniqRecord: index('module_state_proj_mod_col_idx').on(t.projectId, t.moduleId, t.collection),
    uniqKey:    uniqueIndex('module_state_record_uniq').on(t.projectId, t.moduleId, t.collection, t.recordId),
  })
);

// ── Append-Only Module Audit Events ───────────────────────────────────────────
export const moduleEvents = pgTable(
  'module_events',
  {
    id:          serial('id').primaryKey(),
    projectId:   text('project_id').notNull(),
    moduleId:    text('module_id').notNull(),
    action:      text('action').notNull(),
    actor:       text('actor').notNull().default('system'),
    payloadJson: text('payload_json').notNull().default('{}'),
    createdAt:   bigint('created_at', { mode: 'number' }).notNull(),
  },
  (t) => ({
    idxProjMod: index('module_events_proj_mod_idx').on(t.projectId, t.moduleId),
  })
);

// ── Compiled Blueprint Deployments (SRS API-033 / API-037) ───────────────────
export const deployments = pgTable(
  'deployments',
  {
    id:            serial('id').primaryKey(),
    deploymentId:  text('deployment_id').notNull(),
    projectId:     text('project_id').notNull(),
    blueprintHash: text('blueprint_hash').notNull(),
    manifestHash:  text('manifest_hash').notNull(),
    blueprintJson: text('blueprint_json').notNull(),
    manifestJson:  text('manifest_json').notNull(),
    substrate:     text('substrate').notNull().default('native'),
    status:        text('status').notNull().default('active'),
    createdAt:     bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt:     bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (t) => ({
    uniqDeploymentId: uniqueIndex('deployments_deployment_id_uniq').on(t.deploymentId),
    idxProjectId:     index('deployments_project_id_idx').on(t.projectId),
  })
);

// ── Generated Surface Collection Records (SRS API-075 / API-080) ─────────────
export const surfaceRecords = pgTable(
  'surface_records',
  {
    id:           serial('id').primaryKey(),
    deploymentId: text('deployment_id').notNull(),
    collection:   text('collection').notNull(),
    recordKey:    text('record_key').notNull(),
    recordHash:   text('record_hash').notNull(),
    dataJson:     text('data_json').notNull(),
    actor:        text('actor').notNull().default('system'),
    createdAt:    bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt:    bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (t) => ({
    uniqDeployColKey: uniqueIndex('surface_records_uniq').on(t.deploymentId, t.collection, t.recordKey),
    idxDeployCol:     index('surface_records_deploy_col_idx').on(t.deploymentId, t.collection),
  })
);

// ── Managed Private Chains (SRS API-039 / API-042 / API-043) ──────────────────
export const managedChains = pgTable(
  'managed_chains',
  {
    deploymentId:   text('deployment_id').primaryKey(),
    projectId:      text('project_id').notNull(),
    targetMode:     text('target_mode').notNull().default('local_private'),
    chainSpec:      text('chain_spec').notNull().default('dev'),
    chainId:        text('chain_id').notNull(),
    dcfProfile:     text('dcf_profile').notNull().default('DCF'),
    region:         text('region').notNull().default('local'),
    rpcUrl:         text('rpc_url').notNull(),
    rpcPort:        integer('rpc_port').notNull(),
    p2pPort:        integer('p2p_port').notNull(),
    basePath:       text('base_path').notNull(),
    genesisPath:    text('genesis_path').notNull().default(''),
    genesisHash:    text('genesis_hash').notNull().default(''),
    pidsJson:       text('pids_json').notNull().default('[]'),
    validatorCount: integer('validator_count').notNull().default(1),
    status:         text('status').notNull().default('provisioning'),
    createdAt:      bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt:      bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (t) => ({
    idxProj: index('managed_chains_project_idx').on(t.projectId),
  })
);

// ── 7-Stage Deployment Runs (SRS API-037 / API-041) ───────────────────────────
export const deploymentRuns = pgTable(
  'deployment_runs',
  {
    deploymentId:      text('deployment_id').primaryKey(),
    projectId:         text('project_id').notNull(),
    status:            text('status').notNull().default('running'),
    targetMode:        text('target_mode').notNull().default('existing_network'),
    actor:             text('actor').notNull().default('system'),
    blueprintHash:     text('blueprint_hash').notNull().default(''),
    manifestHash:      text('manifest_hash').notNull().default(''),
    chainDeploymentId: text('chain_deployment_id').notNull().default(''),
    rpcUrl:            text('rpc_url').notNull().default(''),
    healthJson:        text('health_json').notNull().default('{}'),
    logsJson:          text('logs_json').notNull().default('[]'),
    startedAt:         bigint('started_at', { mode: 'number' }).notNull(),
    endedAt:           bigint('ended_at', { mode: 'number' }),
  },
  (t) => ({
    idxProj: index('deployment_runs_project_idx').on(t.projectId),
  })
);

export const deploymentStages = pgTable(
  'deployment_stages',
  {
    id:           serial('id').primaryKey(),
    deploymentId: text('deployment_id').notNull(),
    stageNumber:  integer('stage_number').notNull(),
    name:         text('name').notNull(),
    status:       text('status').notNull().default('pending'),
    startedAt:    bigint('started_at', { mode: 'number' }),
    endedAt:      bigint('ended_at', { mode: 'number' }),
    detail:       text('detail').notNull().default(''),
    error:        text('error'),
  },
  (t) => ({
    uniqDepStage: uniqueIndex('deployment_stages_dep_stage_uniq').on(t.deploymentId, t.stageNumber),
  })
);

// ── Step 1 Foundation & Step 3 DB Schema ──────────────────────────────────────
export const projectFoundations = pgTable('project_foundations', {
  projectId:     text('project_id').primaryKey(),
  name:          text('name').notNull().default(''),
  description:   text('description').notNull().default(''),
  division:      text('division').notNull().default('dapp'),
  projectType:   text('project_type').notNull().default('dapp'),
  visibility:    text('visibility').notNull().default('public'),
  targetMode:    text('target_mode').notNull().default('existing_network'),
  legacyMode:    text('legacy_mode').notNull().default('none'),
  templatesJson: text('templates_json').notNull().default('[]'),
  chainJson:     text('chain_json').notNull().default('{}'),
  updatedAt:     bigint('updated_at', { mode: 'number' }).notNull(),
});

export const projectSchemas = pgTable('project_schemas', {
  projectId:       text('project_id').primaryKey(),
  entitiesJson:    text('entities_json').notNull().default('[]'),
  rolesJson:       text('roles_json').notNull().default('[]'),
  permissionsJson: text('permissions_json').notNull().default('[]'),
  logicJson:       text('logic_json').notNull().default('[]'),
  summaryJson:     text('summary_json').notNull().default('{}'),
  updatedAt:       bigint('updated_at', { mode: 'number' }).notNull(),
});

// ── Step 4 Economics / Monetization & Encrypted Provider Secrets (STU-074..082)
export const projectEconomics = pgTable('project_economics', {
  projectId:      text('project_id').primaryKey(),
  division:       text('division').notNull().default('dapp'),
  profileId:      text('profile_id').notNull().default('balanced'),
  revenueJson:    text('revenue_json').notNull().default('{}'),
  paymentsJson:   text('payments_json').notNull().default('{}'),
  assetsJson:     text('assets_json').notNull().default('{}'),
  feesJson:       text('fees_json').notNull().default('{}'),
  complianceJson: text('compliance_json').notNull().default('{}'),
  governanceJson: text('governance_json').notNull().default('{}'),
  updatedAt:      bigint('updated_at', { mode: 'number' }).notNull(),
});

export const projectIntegrations = pgTable(
  'project_integrations',
  {
    id:            serial('id').primaryKey(),
    projectId:     text('project_id').notNull(),
    integrationId: text('integration_id').notNull(),
    category:      text('category').notNull(),
    enabled:       integer('enabled').notNull().default(0),
    environment:   text('environment').notNull().default('dev'),
    settingsJson:  text('settings_json').notNull().default('{}'),
    updatedAt:     bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (t) => ({
    uniqProjInteg: uniqueIndex('project_integrations_proj_integ_uniq').on(t.projectId, t.integrationId),
    idxProj:       index('project_integrations_proj_idx').on(t.projectId),
  })
);

export const projectSecrets = pgTable(
  'project_secrets',
  {
    id:            serial('id').primaryKey(),
    projectId:     text('project_id').notNull(),
    provider:      text('provider').notNull(),
    ciphertextB64: text('ciphertext_b64').notNull(),
    ivB64:         text('iv_b64').notNull(),
    authTagB64:    text('auth_tag_b64').notNull(),
    last4:         text('last4').notNull().default(''),
    updatedAt:     bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (t) => ({
    uniqProjProvider: uniqueIndex('project_secrets_proj_provider_uniq').on(t.projectId, t.provider),
    idxProj:          index('project_secrets_proj_idx').on(t.projectId),
  })
);

// ── Scoped Access Keys (API-082 / DSH-009 / STU-136) ─────────────────────────
export const accessKeys = pgTable(
  'access_keys',
  {
    id:              text('id').primaryKey(),
    projectId:       text('project_id'),
    ownerId:         text('owner_id').notNull(),
    name:            text('name').notNull(),
    keyPrefix:       text('key_prefix').notNull(),
    keyHash:         text('key_hash').notNull(),
    scopesJson:      text('scopes_json').notNull().default('["*"]'),
    rateLimitPerMin: integer('rate_limit_per_min').notNull().default(120),
    expiresAt:       bigint('expires_at', { mode: 'number' }),
    revokedAt:       bigint('revoked_at', { mode: 'number' }),
    usageCount:      integer('usage_count').notNull().default(0),
    lastUsedAt:      bigint('last_used_at', { mode: 'number' }),
    createdAt:       bigint('created_at', { mode: 'number' }).notNull(),
    updatedAt:       bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (t) => ({
    uniqKeyHash: uniqueIndex('access_keys_hash_uniq').on(t.keyHash),
    idxOwner:    index('access_keys_owner_idx').on(t.ownerId),
    idxProj:     index('access_keys_proj_idx').on(t.projectId),
  })
);

export type Block              = typeof blocks.$inferSelect;
export type Extrinsic          = typeof extrinsics.$inferSelect;
export type Account            = typeof accounts.$inferSelect;
export type Validator          = typeof validators.$inferSelect;
export type Contract           = typeof contracts.$inferSelect;
export type ProjectModule      = typeof projectModules.$inferSelect;
export type ModuleStateRecord  = typeof moduleStateRecords.$inferSelect;
export type ModuleEvent        = typeof moduleEvents.$inferSelect;
export type Deployment         = typeof deployments.$inferSelect;
export type SurfaceRecord      = typeof surfaceRecords.$inferSelect;
export type ManagedChain       = typeof managedChains.$inferSelect;
export type DeploymentRun      = typeof deploymentRuns.$inferSelect;
export type DeploymentStage    = typeof deploymentStages.$inferSelect;
export type AccessKeyRecord    = typeof accessKeys.$inferSelect;
export type ProjectFoundation  = typeof projectFoundations.$inferSelect;
export type ProjectSchema      = typeof projectSchemas.$inferSelect;
export type ProjectEconomics   = typeof projectEconomics.$inferSelect;
export type ProjectIntegration = typeof projectIntegrations.$inferSelect;
export type ProjectSecret      = typeof projectSecrets.$inferSelect;
