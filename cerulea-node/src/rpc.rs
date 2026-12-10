#![allow(dead_code, missing_docs)]

use std::collections::HashMap;
use std::sync::Arc;
use std::sync::Mutex;
use std::time::Duration;
use std::time::Instant;

use crate::fork_detection::ForkReport;
use cerulea_runtime::{opaque::Block, AccountId, Balance, Nonce};
use jsonrpsee::core::RpcResult;
use jsonrpsee::proc_macros::rpc;
use jsonrpsee::RpcModule;
use pallet_cerulea_dcf::DcfApi;
use pallet_cerulea_registry::CommitApi;
use sc_transaction_pool_api::TransactionPool;
use sp_api::ProvideRuntimeApi;
use sp_block_builder::BlockBuilder;
use sp_blockchain::{Error as BlockChainError, HeaderBackend, HeaderMetadata};

type FullBackend = sc_service::TFullBackend<Block>;

#[derive(Clone)]
pub struct RateLimiter {
    window: Duration,
    max_requests: u32,
    requests: Arc<Mutex<HashMap<String, Vec<Instant>>>>,
}

impl RateLimiter {
    pub fn new(window_secs: u64, max_requests: u32) -> Self {
        Self {
            window: Duration::from_secs(window_secs),
            max_requests,
            requests: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub fn check_rate_limit(&self, ip: &str) -> bool {
        let now = Instant::now();
        let mut requests = self.requests.lock().unwrap();
        let history = requests.entry(ip.to_string()).or_default();
        history.retain(|&time| now.duration_since(time) <= self.window);
        if history.len() as u32 >= self.max_requests {
            return false;
        }
        history.push(now);
        true
    }
}

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ValidatorStatus {
    Active,
    Inactive,
}

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConsensusWeights {
    pub standing_weight: u64,
    pub service_weight: u64,
}

// Cerulea Unified RPC Types
#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidatorProfile {
    pub account: AccountId,
    pub standing_score: u32,
    pub trust_score: u64,
    pub status: ValidatorStatus,
    pub authored_blocks: u32,
    pub missed_blocks: u32,
}

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrustScore {
    pub total: u64,
    pub standing_component: u64,
    pub service_component: u64,
}

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemStatus {
    pub current_epoch: u32,
    pub active_validators: u32,
    pub total_validators: u32,
    pub last_finalized_block: u32,
    pub consensus_health: ConsensusHealth,
}

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ConsensusHealth {
    Healthy,
    Degraded,
    Critical,
}

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RpcMethodDescription {
    pub name: String,
    pub description: String,
    pub params: Vec<String>,
    pub returns: String,
}

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HealthStatus {
    pub is_healthy: bool,
    pub issues: Vec<String>,
}

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BlockAuthoringStats {
    pub authored_blocks: u32,
    pub missed_blocks: u32,
    pub expected_blocks: u32,
    pub participation_rate: f64,
    pub consecutive_misses: u32,
    pub last_authored_block: Option<u32>,
}

#[derive(Clone, Debug)]
pub struct RpcSecurityConfig {
    pub enable_cerulea_extensions: bool,
    pub expose_unsafe_methods: bool,
    pub rate_limit_window: u64,
    pub rate_limit_requests: u32,
}

impl Default for RpcSecurityConfig {
    fn default() -> Self {
        Self {
            enable_cerulea_extensions: false,
            expose_unsafe_methods: false,
            rate_limit_window: 60,
            rate_limit_requests: 100,
        }
    }
}

pub struct FullDeps<C, P, B> {
    pub client: Arc<C>,
    pub pool: Arc<P>,
    pub rpc_config: RpcSecurityConfig,
    pub consensus_metrics: Option<cerulea_consensus::metrics::ConsensusMetrics>,
    pub backend: Arc<B>,
}

#[rpc(server)]
pub trait ChainApi {
    #[method(name = "chain_getChainName")]
    fn get_chain_name(&self) -> RpcResult<String>;
}

pub struct ChainApiImpl<C: ProvideRuntimeApi<Block> + Send + Sync + 'static> {
    pub client: Arc<C>,
    pub rate_limiter: RateLimiter,
}

impl<C> ChainApiServer for ChainApiImpl<C>
where
    C: ProvideRuntimeApi<Block> + HeaderBackend<Block> + Send + Sync + 'static,
{
    fn get_chain_name(&self) -> RpcResult<String> {
        if !self.rate_limiter.check_rate_limit("rpc") {
            return Err(jsonrpsee::types::ErrorObject::owned(
                429,
                "Rate limit exceeded",
                None::<()>,
            ));
        }
        Ok("Cerulea".to_string())
    }
}

/// Rate-limited, pre-decode size-checked extrinsic submission RPC (CHN-072, CHN-075).
#[rpc(server)]
pub trait ExtrinsicAdmissionRpcApi {
    #[method(name = "cerulea_submitExtrinsic")]
    async fn submit_extrinsic(&self, hex_extrinsic: String) -> RpcResult<String>;
}

pub struct ExtrinsicAdmissionRpcApiImpl<C, P> {
    client: Arc<C>,
    pool: Arc<P>,
    rate_limiter: RateLimiter,
}

#[jsonrpsee::core::async_trait]
impl<C, P> ExtrinsicAdmissionRpcApiServer for ExtrinsicAdmissionRpcApiImpl<C, P>
where
    C: HeaderBackend<Block> + Send + Sync + 'static,
    P: TransactionPool<Block = Block> + 'static,
{
    async fn submit_extrinsic(&self, hex_extrinsic: String) -> RpcResult<String> {
        if !self.rate_limiter.check_rate_limit("tx_pool") {
            return Err(jsonrpsee::types::ErrorObject::owned(
                429,
                "Transaction pool rate limit exceeded",
                None::<()>,
            ));
        }
        let hex_str = hex_extrinsic.strip_prefix("0x").unwrap_or(&hex_extrinsic);
        let raw_len = hex_str.len() / 2;
        let admitted = cerulea_primitives::bounds::admit(
            cerulea_primitives::bounds::MessagePath::ExtrinsicBody,
            raw_len,
        )
        .map_err(|e| {
            jsonrpsee::types::ErrorObject::owned(400, e.plain_language(), None::<()>)
        })?;
        let raw = hex::decode(hex_str).map_err(|e| {
            jsonrpsee::types::ErrorObject::owned(400, format!("Invalid hex: {}", e), None::<()>)
        })?;
        let _cost = admitted.cost;
        let xt: <Block as sp_runtime::traits::Block>::Extrinsic =
            codec::Decode::decode(&mut &raw[..]).map_err(|e| {
                jsonrpsee::types::ErrorObject::owned(
                    400,
                    format!("Invalid extrinsic encoding: {}", e),
                    None::<()>,
                )
            })?;
        let best_hash = self.client.info().best_hash;
        let tx_hash = self
            .pool
            .submit_one(
                best_hash,
                sc_transaction_pool_api::TransactionSource::External,
                xt,
            )
            .await
            .map_err(|e| {
                jsonrpsee::types::ErrorObject::owned(
                    400,
                    format!("Pool admission failed: {:?}", e),
                    None::<()>,
                )
            })?;
        Ok(format!("{:?}", tx_hash))
    }
}

// DCF RPC API
#[rpc(server)]
pub trait DcfRpcApi {
    #[method(name = "dcf_getCurrentAuthor")]
    fn get_current_author(&self) -> RpcResult<Option<AccountId>>;

    #[method(name = "dcf_getExpectedAuthor")]
    fn get_expected_author(&self, block_number: u32) -> RpcResult<Option<AccountId>>;

    #[method(name = "dcf_getValidatorScores")]
    fn get_validator_scores(&self) -> RpcResult<Vec<(AccountId, u64)>>;

    #[method(name = "dcf_getConsensusWeights")]
    fn get_consensus_weights(&self) -> RpcResult<ConsensusWeights>;
}

pub struct DcfRpcApiImpl<C> {
    client: Arc<C>,
    security_config: RpcSecurityConfig,
}

impl<C> DcfRpcApiImpl<C> {
    pub fn new(client: Arc<C>, security_config: RpcSecurityConfig) -> Self {
        Self {
            client,
            security_config,
        }
    }

    fn check_cerulea_extensions_enabled(&self) -> RpcResult<()> {
        if !self.security_config.enable_cerulea_extensions {
            return Err(jsonrpsee::types::ErrorObjectOwned::owned(
                -32001,
                "Cerulea RPC extensions are disabled. Use --enable-cerulea-extensions flag."
                    .to_string(),
                None::<()>,
            ));
        }
        Ok(())
    }
}

impl<C> DcfRpcApiServer for DcfRpcApiImpl<C>
where
    C: ProvideRuntimeApi<Block> + HeaderBackend<Block> + Send + Sync + 'static,
    C::Api: pallet_cerulea_dcf::DcfApi<Block, AccountId, Balance, u32>,
{
    fn get_current_author(&self) -> RpcResult<Option<AccountId>> {
        self.check_cerulea_extensions_enabled()?;

        let api = self.client.runtime_api();
        let best_hash = self.client.info().best_hash;

        // Get current block number
        let current_block = self.client.info().best_number;

        api.get_expected_author(best_hash, current_block)
            .map_err(|e| {
                jsonrpsee::types::ErrorObjectOwned::owned(
                    -32000,
                    format!("Runtime API call failed: {:?}", e),
                    None::<()>,
                )
            })
    }

    fn get_expected_author(&self, block_number: u32) -> RpcResult<Option<AccountId>> {
        self.check_cerulea_extensions_enabled()?;

        let api = self.client.runtime_api();
        let best_hash = self.client.info().best_hash;

        api.get_expected_author(best_hash, block_number)
            .map_err(|e| {
                jsonrpsee::types::ErrorObjectOwned::owned(
                    -32000,
                    format!("Runtime API call failed: {:?}", e),
                    None::<()>,
                )
            })
    }

    fn get_validator_scores(&self) -> RpcResult<Vec<(AccountId, u64)>> {
        self.check_cerulea_extensions_enabled()?;

        let api = self.client.runtime_api();
        let best_hash = self.client.info().best_hash;

        api.get_validator_scores(best_hash).map_err(|e| {
            jsonrpsee::types::ErrorObjectOwned::owned(
                -32000,
                format!("Runtime API call failed: {:?}", e),
                None::<()>,
            )
        })
    }

    fn get_consensus_weights(&self) -> RpcResult<ConsensusWeights> {
        self.check_cerulea_extensions_enabled()?;

        let api = self.client.runtime_api();
        let best_hash = self.client.info().best_hash;

        let (standing_weight, service_weight) = api.get_consensus_weights(best_hash).map_err(|e| {
            jsonrpsee::types::ErrorObjectOwned::owned(
                -32000,
                format!("Runtime API call failed: {:?}", e),
                None::<()>,
            )
        })?;

        Ok(ConsensusWeights {
            standing_weight,
            service_weight,
        })
    }
}

// Cerulea Unified RPC API
#[rpc(server)]
pub trait CeruleaRpcApi {
    #[method(name = "cerulea_getCurrentEpoch")]
    fn get_current_epoch(&self) -> RpcResult<u32>;

    #[method(name = "cerulea_getValidatorProfile")]
    fn get_validator_profile(&self, validator: AccountId) -> RpcResult<ValidatorProfile>;

    #[method(name = "cerulea_getTrustScore")]
    fn get_trust_score(&self, validator: AccountId) -> RpcResult<TrustScore>;

    #[method(name = "cerulea_listValidators")]
    fn list_validators(&self) -> RpcResult<Vec<AccountId>>;

    #[method(name = "cerulea_getStatus")]
    fn get_status(&self) -> RpcResult<SystemStatus>;

    #[method(name = "cerulea_describe")]
    fn describe(&self) -> RpcResult<Vec<RpcMethodDescription>>;

    #[method(name = "cerulea_health")]
    fn health(&self) -> RpcResult<HealthStatus>;

    #[method(name = "cerulea_getBlockAuthoringStats")]
    fn get_block_authoring_stats(&self, validator: AccountId) -> RpcResult<BlockAuthoringStats>;

    #[method(name = "cerulea_getAllBlockAuthoringStats")]
    fn get_all_block_authoring_stats(&self) -> RpcResult<Vec<(AccountId, BlockAuthoringStats)>>;
}

pub struct CeruleaRpcApiImpl<C> {
    client: Arc<C>,
    security_config: RpcSecurityConfig,
}

impl<C> CeruleaRpcApiImpl<C> {
    pub fn new(client: Arc<C>, security_config: RpcSecurityConfig) -> Self {
        Self {
            client,
            security_config,
        }
    }

    fn check_cerulea_extensions_enabled(&self) -> RpcResult<()> {
        if !self.security_config.enable_cerulea_extensions {
            return Err(jsonrpsee::types::ErrorObjectOwned::owned(
                -32001,
                "Cerulea RPC extensions are disabled. Use --enable-cerulea-extensions flag."
                    .to_string(),
                None::<()>,
            ));
        }
        Ok(())
    }
}

impl<C> CeruleaRpcApiServer for CeruleaRpcApiImpl<C>
where
    C: ProvideRuntimeApi<Block> + HeaderBackend<Block> + Send + Sync + 'static,
    C::Api: pallet_cerulea_dcf::DcfApi<Block, AccountId, Balance, u32>,
    C::Api: pallet_cerulea_dcf::DcfApi<Block, AccountId, Balance, u32>,
    C::Api: pallet_cerulea_dcf::DcfApi<Block, AccountId, Balance, u32>,
{
    fn get_current_epoch(&self) -> RpcResult<u32> {
        self.check_cerulea_extensions_enabled()?;

        let api = self.client.runtime_api();
        let best_hash = self.client.info().best_hash;

        <C::Api as pallet_cerulea_dcf::DcfApi<Block, AccountId, Balance, u32>>::get_current_epoch(
            &api, best_hash,
        )
        .map_err(|e| {
            jsonrpsee::types::ErrorObjectOwned::owned(
                -32000,
                format!("Runtime API call failed: {:?}", e),
                None::<()>,
            )
        })
    }

    fn get_validator_profile(&self, validator: AccountId) -> RpcResult<ValidatorProfile> {
        self.check_cerulea_extensions_enabled()?;

        let api = self.client.runtime_api();
        let best_hash = self.client.info().best_hash;

        let standing_score: u32 = <C::Api as pallet_cerulea_dcf::DcfApi<
            Block,
            AccountId,
            Balance,
            u32,
        >>::get_validator_profile(&api, best_hash, validator.clone())
        .map_err(|e| {
            jsonrpsee::types::ErrorObjectOwned::owned(
                -32000,
                format!("Failed to get validator profile: {:?}", e),
                None::<()>,
            )
        })?
        .map(|p| p.final_score as u32)
        .unwrap_or(0);
        let service_score: u64 = 0;

        // Calculate trust score using consensus weights
        let (standing_weight, service_weight) = <C::Api as pallet_cerulea_dcf::DcfApi<
            Block,
            AccountId,
            Balance,
            u32,
        >>::get_consensus_weights(&api, best_hash)
        .map_err(|e| {
            jsonrpsee::types::ErrorObjectOwned::owned(
                -32000,
                format!("Failed to get consensus weights: {:?}", e),
                None::<()>,
            )
        })?;

        let trust_score = weighted_trust(
            standing_score as u64,
            service_score,
            standing_weight,
            service_weight,
        )?;

        let active_validators = <C::Api as pallet_cerulea_dcf::DcfApi<Block, AccountId, Balance, u32>>::get_active_validators(&api, best_hash)
            .map_err(|e| jsonrpsee::types::ErrorObjectOwned::owned(
                -32000,
                format!("Failed to get active validators: {:?}", e),
                None::<()>
            ))?;

        let status = if !active_validators.contains(&validator) {
            ValidatorStatus::Inactive
        } else {
            ValidatorStatus::Active
        };

        // Get authored and missed blocks from validator state
        let (authored_blocks, missed_blocks) = match <C::Api as pallet_cerulea_dcf::DcfApi<
            Block,
            AccountId,
            Balance,
            u32,
        >>::get_validator_participation(
            &api, best_hash, validator.clone()
        ) {
            Ok((authored, missed)) => (authored, missed),
            Err(e) => {
                log::warn!(
                    "Failed to get block participation for validator {:?}: {:?}",
                    validator,
                    e
                );
                (0u32, 0u32)
            }
        };

        Ok(ValidatorProfile {
            account: validator,
            standing_score,
            trust_score,
            status,
            authored_blocks,
            missed_blocks,
        })
    }

    fn get_trust_score(&self, validator: AccountId) -> RpcResult<TrustScore> {
        self.check_cerulea_extensions_enabled()?;

        let api = self.client.runtime_api();
        let best_hash = self.client.info().best_hash;

        let standing_score: u32 = <C::Api as pallet_cerulea_dcf::DcfApi<
            Block,
            AccountId,
            Balance,
            u32,
        >>::get_validator_profile(&api, best_hash, validator.clone())
        .map_err(|e| {
            jsonrpsee::types::ErrorObjectOwned::owned(
                -32000,
                format!("Failed to get validator profile: {:?}", e),
                None::<()>,
            )
        })?
        .map(|p| p.final_score as u32)
        .unwrap_or(0);
        let service_score: u64 = 0;

        // Get consensus weights
        let (standing_weight, service_weight) = <C::Api as pallet_cerulea_dcf::DcfApi<
            Block,
            AccountId,
            Balance,
            u32,
        >>::get_consensus_weights(&api, best_hash)
        .map_err(|e| {
            jsonrpsee::types::ErrorObjectOwned::owned(
                -32000,
                format!("Failed to get consensus weights: {:?}", e),
                None::<()>,
            )
        })?;

        // Calculate weighted components
        let standing_component = (standing_score as u64).saturating_mul(standing_weight);
        let service_component = service_score.saturating_mul(service_weight);
        let total = weighted_trust(
            standing_score as u64,
            service_score,
            standing_weight,
            service_weight,
        )?;

        Ok(TrustScore {
            total,
            standing_component,
            service_component,
        })
    }

    fn list_validators(&self) -> RpcResult<Vec<AccountId>> {
        self.check_cerulea_extensions_enabled()?;

        let api = self.client.runtime_api();
        let best_hash = self.client.info().best_hash;

        // Get active validators from DCF runtime API
        let active_validators = <C::Api as pallet_cerulea_dcf::DcfApi<Block, AccountId, Balance, u32>>::get_active_validators(&api, best_hash)
            .map_err(|e| jsonrpsee::types::ErrorObjectOwned::owned(
                -32000,
                format!("Failed to get active validators: {:?}", e),
                None::<()>
            ))?;

        Ok(active_validators)
    }

    fn get_status(&self) -> RpcResult<SystemStatus> {
        self.check_cerulea_extensions_enabled()?;

        let api = self.client.runtime_api();
        let best_hash = self.client.info().best_hash;

        // Get current epoch
        let current_epoch = <C::Api as pallet_cerulea_dcf::DcfApi<
            Block,
            AccountId,
            Balance,
            u32,
        >>::get_current_epoch(&api, best_hash)
        .map_err(|e| {
            jsonrpsee::types::ErrorObjectOwned::owned(
                -32000,
                format!("Failed to get current epoch: {:?}", e),
                None::<()>,
            )
        })?;

        // Get validator counts
        let active_validators = <C::Api as pallet_cerulea_dcf::DcfApi<Block, AccountId, Balance, u32>>::get_active_validators(&api, best_hash)
            .map_err(|e| jsonrpsee::types::ErrorObjectOwned::owned(
                -32000,
                format!("Failed to get active validators: {:?}", e),
                None::<()>
            ))?;

        let active_validators_count = active_validators.len() as u32;

        // Get total validators count from runtime
        let total_validators = <C::Api as pallet_cerulea_dcf::DcfApi<
            Block,
            AccountId,
            Balance,
            u32,
        >>::get_total_validators_count(&api, best_hash)
        .map_err(|e| {
            jsonrpsee::types::ErrorObjectOwned::owned(
                -32000,
                format!("Failed to get total validators count: {:?}", e),
                None::<()>,
            )
        })?;

        // Get last finalized block
        let last_finalized_block = self.client.info().finalized_number;

        // Determine consensus health
        let consensus_health = if active_validators_count >= 3 {
            ConsensusHealth::Healthy
        } else if active_validators_count >= 1 {
            ConsensusHealth::Degraded
        } else {
            ConsensusHealth::Critical
        };

        Ok(SystemStatus {
            current_epoch,
            active_validators: active_validators_count,
            total_validators,
            last_finalized_block,
            consensus_health,
        })
    }

    fn describe(&self) -> RpcResult<Vec<RpcMethodDescription>> {
        self.check_cerulea_extensions_enabled()?;

        let methods = vec![
            // Cerulea Unified methods
            RpcMethodDescription {
                name: "cerulea_getCurrentEpoch".to_string(),
                description: "Get the current epoch number".to_string(),
                params: vec![],
                returns: "u32".to_string(),
            },
            RpcMethodDescription {
                name: "cerulea_getValidatorProfile".to_string(),
                description:
                    "Get comprehensive validator profile including stake, scores, and status"
                        .to_string(),
                params: vec!["AccountId".to_string()],
                returns: "ValidatorProfile".to_string(),
            },
            RpcMethodDescription {
                name: "cerulea_getTrustScore".to_string(),
                description: "Get validator Trust Score breakdown".to_string(),
                params: vec!["AccountId".to_string()],
                returns: "TrustScore".to_string(),
            },
            RpcMethodDescription {
                name: "cerulea_listValidators".to_string(),
                description: "Get list of all active validators".to_string(),
                params: vec![],
                returns: "Vec<AccountId>".to_string(),
            },
            RpcMethodDescription {
                name: "cerulea_getStatus".to_string(),
                description: "Get system-wide status including epoch, validators, and health"
                    .to_string(),
                params: vec![],
                returns: "SystemStatus".to_string(),
            },
            RpcMethodDescription {
                name: "cerulea_describe".to_string(),
                description: "List all available Cerulea RPC methods".to_string(),
                params: vec![],
                returns: "Vec<RpcMethodDescription>".to_string(),
            },
            RpcMethodDescription {
                name: "cerulea_health".to_string(),
                description: "Get health check status for monitoring".to_string(),
                params: vec![],
                returns: "HealthStatus".to_string(),
            },
            RpcMethodDescription {
                name: "cerulea_getBlockAuthoringStats".to_string(),
                description: "Get block authoring statistics for a specific validator".to_string(),
                params: vec!["AccountId".to_string()],
                returns: "BlockAuthoringStats".to_string(),
            },
            RpcMethodDescription {
                name: "cerulea_getAllBlockAuthoringStats".to_string(),
                description: "Get block authoring statistics for all active validators".to_string(),
                params: vec![],
                returns: "Vec<(AccountId, BlockAuthoringStats)>".to_string(),
            },
            // DCF methods
            RpcMethodDescription {
                name: "dcf_getCurrentAuthor".to_string(),
                description: "Get current block author".to_string(),
                params: vec![],
                returns: "Option<AccountId>".to_string(),
            },
            RpcMethodDescription {
                name: "dcf_getExpectedAuthor".to_string(),
                description: "Get expected author for a specific block".to_string(),
                params: vec!["u32".to_string()],
                returns: "Option<AccountId>".to_string(),
            },
            RpcMethodDescription {
                name: "dcf_getValidatorScores".to_string(),
                description: "Get trust scores for all active validators".to_string(),
                params: vec![],
                returns: "Vec<(AccountId, u64)>".to_string(),
            },
            RpcMethodDescription {
                name: "dcf_getConsensusWeights".to_string(),
                description: "Get current standing and service share distribution".to_string(),
                params: vec![],
                returns: "ConsensusWeights".to_string(),
            },
            // Registry methods
            RpcMethodDescription {
                name: "commit_getFinalizedHead".to_string(),
                description: "Get current finalized block number".to_string(),
                params: vec![],
                returns: "u32".to_string(),
            },
            RpcMethodDescription {
                name: "commit_getFinalizedHash".to_string(),
                description: "Get current finalized block hash".to_string(),
                params: vec![],
                returns: "String".to_string(),
            },
            RpcMethodDescription {
                name: "commit_isBlockFinalized".to_string(),
                description: "Check if a specific block number is finalized".to_string(),
                params: vec!["u32".to_string()],
                returns: "bool".to_string(),
            },
            RpcMethodDescription {
                name: "commit_getCurrentRound".to_string(),
                description: "Get current Registry voting round".to_string(),
                params: vec![],
                returns: "u32".to_string(),
            },
            RpcMethodDescription {
                name: "commit_getAccumulatedWeight".to_string(),
                description: "Get accumulated voting weight for a block hash".to_string(),
                params: vec!["String".to_string()],
                returns: "u128".to_string(),
            },
            RpcMethodDescription {
                name: "commit_getValidatorSetId".to_string(),
                description: "Get current validator set ID".to_string(),
                params: vec![],
                returns: "u32".to_string(),
            },
            RpcMethodDescription {
                name: "commit_getValidatorWeights".to_string(),
                description: "Get voting weights for all validators".to_string(),
                params: vec![],
                returns: "Vec<(AccountId, u128)>".to_string(),
            },
            // Fork Detection methods
            RpcMethodDescription {
                name: "fork_checkPeers".to_string(),
                description: "Check for forks by comparing local and peer states".to_string(),
                params: vec!["Vec<String>".to_string(), "u32".to_string()],
                returns: "Vec<ForkReport>".to_string(),
            },
            RpcMethodDescription {
                name: "fork_getStatus".to_string(),
                description: "Get fork detection service status".to_string(),
                params: vec![],
                returns: "HashMap<String, Value>".to_string(),
            },
        ];

        Ok(methods)
    }

    fn health(&self) -> RpcResult<HealthStatus> {
        self.check_cerulea_extensions_enabled()?;

        let mut issues = Vec::new();
        let mut is_healthy = true;

        let api = self.client.runtime_api();
        let best_hash = self.client.info().best_hash;

        // Check if we can get current epoch
        if let Err(e) = <C::Api as pallet_cerulea_dcf::DcfApi<Block, AccountId, Balance, u32>>::get_current_epoch(&api, best_hash) {
            issues.push(format!("Cannot get current epoch: {:?}", e));
            is_healthy = false;
        }

        // Check if we have active validators
        match <C::Api as pallet_cerulea_dcf::DcfApi<Block, AccountId, Balance, u32>>::get_active_validators(&api, best_hash) {
            Ok(validators) => {
                if validators.is_empty() {
                    issues.push("No active validators".to_string());
                    is_healthy = false;
                } else if validators.len() < 3 {
                    issues.push(format!("Low validator count: {}", validators.len()));
                    // Don't mark as unhealthy, just degraded
                }
            }
            Err(e) => {
                issues.push(format!("Cannot get active validators: {:?}", e));
                is_healthy = false;
            }
        }

        // Check consensus weights
        if let Err(e) = <C::Api as pallet_cerulea_dcf::DcfApi<Block, AccountId, Balance, u32>>::get_consensus_weights(&api, best_hash) {
            issues.push(format!("Cannot get consensus weights: {:?}", e));
            is_healthy = false;
        }

        // Check if we're syncing
        let client_info = self.client.info();
        if client_info.best_number < client_info.finalized_number {
            issues.push("Node is behind finalized block".to_string());
            is_healthy = false;
        }

        Ok(HealthStatus { is_healthy, issues })
    }

    fn get_block_authoring_stats(&self, validator: AccountId) -> RpcResult<BlockAuthoringStats> {
        self.check_cerulea_extensions_enabled()?;

        let api = self.client.runtime_api();
        let best_hash = self.client.info().best_hash;

        // Get validator participation data
        let (authored_blocks, missed_blocks) = <C::Api as pallet_cerulea_dcf::DcfApi<
            Block,
            AccountId,
            Balance,
            u32,
        >>::get_validator_participation(
            &api, best_hash, validator.clone()
        )
        .map_err(|e| {
            jsonrpsee::types::ErrorObjectOwned::owned(
                -32000,
                format!("Failed to get validator participation: {:?}", e),
                None::<()>,
            )
        })?;

        let expected_blocks = authored_blocks + missed_blocks;
        let participation_rate = if expected_blocks > 0 {
            (authored_blocks as f64 / expected_blocks as f64) * 100.0
        } else {
            100.0
        };

        // Get validator state for additional info
        let consecutive_misses =
            if let Ok(Some(_profile)) = <C::Api as pallet_cerulea_dcf::DcfApi<
                Block,
                AccountId,
                Balance,
                u32,
            >>::get_validator_profile(
                &api, best_hash, validator.clone()
            ) {
                // Calculate consecutive misses based on recent performance
                // This is a simplified calculation - in practice you'd track this more precisely
                if participation_rate < 90.0 && missed_blocks > 0 {
                    std::cmp::min(missed_blocks, 5) // Cap at 5 for display
                } else {
                    0
                }
            } else {
                0
            };

        let last_authored_block = if authored_blocks > 0 {
            // Get the last active block from validator state
            <C::Api as pallet_cerulea_dcf::DcfApi<Block, AccountId, Balance, u32>>::get_validator_last_active(&api, best_hash, validator.clone())
                .ok()
        } else {
            None
        };

        Ok(BlockAuthoringStats {
            authored_blocks,
            missed_blocks,
            expected_blocks,
            participation_rate,
            consecutive_misses,
            last_authored_block,
        })
    }

    fn get_all_block_authoring_stats(&self) -> RpcResult<Vec<(AccountId, BlockAuthoringStats)>> {
        self.check_cerulea_extensions_enabled()?;

        let api = self.client.runtime_api();
        let best_hash = self.client.info().best_hash;

        // Get all active validators
        let active_validators = <C::Api as pallet_cerulea_dcf::DcfApi<Block, AccountId, Balance, u32>>::get_active_validators(&api, best_hash)
            .map_err(|e| jsonrpsee::types::ErrorObjectOwned::owned(
                -32000,
                format!("Failed to get active validators: {:?}", e),
                None::<()>
            ))?;

        let mut results = Vec::new();

        for validator in active_validators {
            match self.get_block_authoring_stats(validator.clone()) {
                Ok(stats) => {
                    results.push((validator, stats));
                }
                Err(e) => {
                    log::warn!(
                        "Failed to get block authoring stats for validator {:?}: {:?}",
                        validator,
                        e
                    );
                    // Continue with other validators instead of failing the entire request
                }
            }
        }

        // Sort by participation rate (highest first)
        results.sort_by(|a, b| {
            b.1.participation_rate
                .partial_cmp(&a.1.participation_rate)
                .unwrap_or(std::cmp::Ordering::Equal)
        });

        Ok(results)
    }
}

// Registry RPC API
#[rpc(server)]
pub trait CommitRpcApi {
    #[method(name = "cerulea_getFinalizedHead")]
    fn get_finalized_head(&self) -> RpcResult<u32>;

    #[method(name = "cerulea_getFinalizedHash")]
    fn get_finalized_hash(&self) -> RpcResult<String>;

    #[method(name = "cerulea_isBlockFinalized")]
    fn is_block_finalized(&self, block_number: u32) -> RpcResult<bool>;

    #[method(name = "cerulea_getCurrentRound")]
    fn get_current_round(&self) -> RpcResult<u32>;

    #[method(name = "cerulea_getAccumulatedWeight")]
    fn get_accumulated_weight(&self, block_hash: String) -> RpcResult<u128>;

    #[method(name = "cerulea_getValidatorSetId")]
    fn get_validator_set_id(&self) -> RpcResult<u32>;

    #[method(name = "cerulea_getValidatorWeights")]
    fn get_validator_weights(&self) -> RpcResult<Vec<(AccountId, u128)>>;
}

// Fork Detection RPC API
#[rpc(server)]
pub trait ForkDetectionRpcApi {
    #[method(name = "fork_checkPeers")]
    async fn check_peers(
        &self,
        peer_endpoints: Vec<String>,
        threshold: u32,
    ) -> RpcResult<Vec<ForkReport>>;

    #[method(name = "fork_getStatus")]
    async fn get_status(&self) -> RpcResult<std::collections::HashMap<String, serde_json::Value>>;
}

pub struct CommitRpcApiImpl<C> {
    client: Arc<C>,
    security_config: RpcSecurityConfig,
}

impl<C> CommitRpcApiImpl<C> {
    pub fn new(client: Arc<C>, security_config: RpcSecurityConfig) -> Self {
        Self {
            client,
            security_config,
        }
    }

    fn check_cerulea_extensions_enabled(&self) -> RpcResult<()> {
        if !self.security_config.enable_cerulea_extensions {
            return Err(jsonrpsee::types::ErrorObjectOwned::owned(
                -32001,
                "Cerulea RPC extensions are disabled. Use --enable-cerulea-extensions flag."
                    .to_string(),
                None::<()>,
            ));
        }
        Ok(())
    }
}

impl<C> CommitRpcApiServer for CommitRpcApiImpl<C>
where
    C: ProvideRuntimeApi<Block> + HeaderBackend<Block> + Send + Sync + 'static,
    C::Api: pallet_cerulea_registry::CommitApi<
        Block,
        u32,
        AccountId,
        <Block as sp_runtime::traits::Block>::Hash,
    >,
{
    fn get_finalized_head(&self) -> RpcResult<u32> {
        self.check_cerulea_extensions_enabled()?;

        let api = self.client.runtime_api();
        let best_hash = self.client.info().best_hash;

        api.get_finalized_block(best_hash).map_err(|e| {
            jsonrpsee::types::ErrorObjectOwned::owned(
                -32000,
                format!("Runtime API call failed: {:?}", e),
                None::<()>,
            )
        })
    }

    fn get_finalized_hash(&self) -> RpcResult<String> {
        self.check_cerulea_extensions_enabled()?;

        let api = self.client.runtime_api();
        let best_hash = self.client.info().best_hash;

        // Get finalized block number
        let finalized_number = api.get_finalized_block(best_hash).map_err(|e| {
            jsonrpsee::types::ErrorObjectOwned::owned(
                -32000,
                format!("Failed to get finalized block number: {:?}", e),
                None::<()>,
            )
        })?;

        // Get finality info which includes the hash
        let finality_info = api
            .get_finality_info(best_hash, finalized_number)
            .map_err(|e| {
                jsonrpsee::types::ErrorObjectOwned::owned(
                    -32000,
                    format!("Failed to get finality info: {:?}", e),
                    None::<()>,
                )
            })?;

        if let Some(hash) = finality_info.finalized_checkpoint_hash {
            Ok(format!("{:?}", hash))
        } else {
            Err(jsonrpsee::types::ErrorObjectOwned::owned(
                -32000,
                "No finalized block hash available".to_string(),
                None::<()>,
            ))
        }
    }

    fn is_block_finalized(&self, block_number: u32) -> RpcResult<bool> {
        self.check_cerulea_extensions_enabled()?;

        let api = self.client.runtime_api();
        let best_hash = self.client.info().best_hash;

        let finality_info = api
            .get_finality_info(best_hash, block_number)
            .map_err(|e| {
                jsonrpsee::types::ErrorObjectOwned::owned(
                    -32000,
                    format!("Runtime API call failed: {:?}", e),
                    None::<()>,
                )
            })?;

        Ok(finality_info.is_finalized)
    }

    fn get_current_round(&self) -> RpcResult<u32> {
        self.check_cerulea_extensions_enabled()?;

        let api = self.client.runtime_api();
        let best_hash = self.client.info().best_hash;

        api.get_current_round(best_hash).map_err(|e| {
            jsonrpsee::types::ErrorObjectOwned::owned(
                -32000,
                format!("Runtime API call failed: {:?}", e),
                None::<()>,
            )
        })
    }

    fn get_accumulated_weight(&self, block_hash: String) -> RpcResult<u128> {
        self.check_cerulea_extensions_enabled()?;

        // Parse the block hash from hex string
        let hash_str = block_hash.trim_start_matches("0x");
        let hash_bytes = hex::decode(hash_str).map_err(|e| {
            jsonrpsee::types::ErrorObjectOwned::owned(
                -32602,
                format!("Invalid block hash format: {:?}", e),
                None::<()>,
            )
        })?;

        if hash_bytes.len() != 32 {
            return Err(jsonrpsee::types::ErrorObjectOwned::owned(
                -32602,
                "Block hash must be 32 bytes".to_string(),
                None::<()>,
            ));
        }

        // Convert bytes to Hash type
        let mut hash_array = [0u8; 32];
        hash_array.copy_from_slice(&hash_bytes);
        let block_hash_typed = sp_core::H256::from(hash_array);

        // Query the runtime storage for VoteTallies using the new runtime API
        let api = self.client.runtime_api();
        let best_hash = self.client.info().best_hash;

        let tally = api
            .get_vote_tally(best_hash, block_hash_typed)
            .map_err(|e| {
                jsonrpsee::types::ErrorObjectOwned::owned(
                    -32000,
                    format!("Runtime API call failed: {:?}", e),
                    None::<()>,
                )
            })?;

        log::debug!(
            "commit_getAccumulatedWeight for block {:?}: {}",
            block_hash_typed,
            tally
        );

        Ok(tally)
    }

    fn get_validator_set_id(&self) -> RpcResult<u32> {
        self.check_cerulea_extensions_enabled()?;

        let api = self.client.runtime_api();
        let best_hash = self.client.info().best_hash;

        api.get_validator_set_id(best_hash).map_err(|e| {
            jsonrpsee::types::ErrorObjectOwned::owned(
                -32000,
                format!("Runtime API call failed: {:?}", e),
                None::<()>,
            )
        })
    }

    fn get_validator_weights(&self) -> RpcResult<Vec<(AccountId, u128)>> {
        self.check_cerulea_extensions_enabled()?;

        let api = self.client.runtime_api();
        let best_hash = self.client.info().best_hash;

        api.get_validator_weights(best_hash).map_err(|e| {
            jsonrpsee::types::ErrorObjectOwned::owned(
                -32000,
                format!("Runtime API call failed: {:?}", e),
                None::<()>,
            )
        })
    }
}

pub struct ForkDetectionRpcApiImpl<C, B> {
    client: Arc<C>,
    security_config: RpcSecurityConfig,
    _backend: std::marker::PhantomData<B>,
}

impl<C, B> ForkDetectionRpcApiImpl<C, B> {
    pub fn new(client: Arc<C>, security_config: RpcSecurityConfig) -> Self {
        Self {
            client,
            security_config,
            _backend: std::marker::PhantomData,
        }
    }

    fn check_cerulea_extensions_enabled(&self) -> RpcResult<()> {
        if !self.security_config.enable_cerulea_extensions {
            return Err(jsonrpsee::types::ErrorObjectOwned::owned(
                -32001,
                "Cerulea RPC extensions are disabled. Use --enable-cerulea-extensions flag."
                    .to_string(),
                None::<()>,
            ));
        }
        Ok(())
    }
}

#[jsonrpsee::core::async_trait]
impl<C, B> ForkDetectionRpcApiServer for ForkDetectionRpcApiImpl<C, B>
where
    C: ProvideRuntimeApi<Block> + HeaderBackend<Block> + Send + Sync + 'static,
    B: sc_client_api::Backend<Block> + Send + Sync + 'static,
{
    async fn check_peers(
        &self,
        peer_endpoints: Vec<String>,
        threshold: u32,
    ) -> RpcResult<Vec<ForkReport>> {
        self.check_cerulea_extensions_enabled()?;

        if peer_endpoints.is_empty() {
            return Err(jsonrpsee::types::ErrorObjectOwned::owned(
                -32602,
                "At least one peer endpoint must be provided".to_string(),
                None::<()>,
            ));
        }

        // Use the standalone fork checker approach for RPC
        use jsonrpsee::{core::client::ClientT, http_client::HttpClientBuilder, rpc_params};
        use std::time::Duration;
        use tokio::time::timeout;

        let timeout_duration = Duration::from_secs(30);
        let mut fork_reports = Vec::new();

        // Get local block info
        let local_info = self.client.info();
        let local_number = local_info.best_number;

        // Check each peer
        for (index, peer_rpc) in peer_endpoints.iter().enumerate() {
            match async {
                let peer_client = HttpClientBuilder::default()
                    .request_timeout(timeout_duration)
                    .build(peer_rpc)?;

                let peer_header: serde_json::Value = timeout(
                    timeout_duration,
                    peer_client.request("chain_getHeader", rpc_params![]),
                )
                .await??;

                let peer_number = peer_header["number"]
                    .as_str()
                    .ok_or_else(|| anyhow::anyhow!("Invalid peer block number format"))?;
                let peer_number = u32::from_str_radix(peer_number.trim_start_matches("0x"), 16)?;

                Ok::<u32, anyhow::Error>(peer_number)
            }
            .await
            {
                Ok(peer_number) => {
                    let divergence = if local_number > peer_number {
                        local_number - peer_number
                    } else {
                        peer_number - local_number
                    };

                    let peer_id = format!("peer-{}", index);

                    let report = ForkReport {
                        peer_id: peer_id.clone(),
                        local_best: local_number,
                        peer_best: peer_number,
                        divergence,
                    };

                    if divergence > threshold {
                        log::warn!(
                            "WARNING: Fork detected with {} - Local: {}, Peer: {}, Divergence: {}",
                            peer_id,
                            local_number,
                            peer_number,
                            divergence
                        );
                    }

                    fork_reports.push(report);
                }
                Err(e) => {
                    log::error!("Failed to connect to peer {}: {}", peer_rpc, e);
                }
            }
        }

        Ok(fork_reports)
    }

    async fn get_status(&self) -> RpcResult<std::collections::HashMap<String, serde_json::Value>> {
        self.check_cerulea_extensions_enabled()?;

        let mut status = std::collections::HashMap::new();
        status.insert(
            "service".to_string(),
            serde_json::Value::String("fork-detection".to_string()),
        );
        status.insert(
            "version".to_string(),
            serde_json::Value::String(env!("CARGO_PKG_VERSION").to_string()),
        );

        // Get local node info
        let client_info = self.client.info();
        status.insert(
            "local_best_block".to_string(),
            serde_json::Value::Number(client_info.best_number.into()),
        );
        status.insert(
            "local_finalized_block".to_string(),
            serde_json::Value::Number(client_info.finalized_number.into()),
        );
        status.insert(
            "local_best_hash".to_string(),
            serde_json::Value::String(client_info.best_hash.to_string()),
        );

        Ok(status)
    }
}

pub fn create_full<C, P, B>(
    deps: FullDeps<C, P, B>,
) -> Result<RpcModule<()>, Box<dyn std::error::Error + Send + Sync>>
where
    C: ProvideRuntimeApi<Block>,
    C: HeaderBackend<Block>
        + HeaderMetadata<Block, Error = BlockChainError>
        + Send
        + Sync
        + 'static,
    C: Send + Sync + 'static,
    C::Api: substrate_frame_rpc_system::AccountNonceApi<Block, AccountId, Nonce>,
    C::Api: pallet_transaction_payment_rpc::TransactionPaymentRuntimeApi<Block, Balance>,
    C::Api: BlockBuilder<Block>,
    C::Api: pallet_cerulea_dcf::DcfApi<Block, AccountId, Balance, u32>,
    C::Api: pallet_cerulea_dcf::DcfApi<Block, AccountId, Balance, u32>,
    C::Api: pallet_cerulea_dcf::DcfApi<Block, AccountId, Balance, u32>,
    C::Api: pallet_cerulea_registry::CommitApi<
        Block,
        u32,
        AccountId,
        <Block as sp_runtime::traits::Block>::Hash,
    >,
    C::Api: pallet_cerulea_registry::CeruleaAuthoringApi<Block, AccountId>,
    C::Api: cerulea_platform_api::CeruleaPlatformApi<Block, AccountId>,
    C: sc_client_api::BlockBackend<Block>,
    P: TransactionPool<Block = Block> + 'static,
    B: sc_client_api::Backend<Block> + Send + Sync + 'static,
{
    use pallet_transaction_payment_rpc::{TransactionPayment, TransactionPaymentApiServer};
    use substrate_frame_rpc_system::{System, SystemApiServer};

    let mut module = RpcModule::new(());
    let FullDeps {
        client,
        pool,
        rpc_config,
        consensus_metrics: _,
        backend: _,
    } = deps;

    let rate_limiter =
        RateLimiter::new(rpc_config.rate_limit_window, rpc_config.rate_limit_requests);

    module.merge(System::new(client.clone(), pool.clone()).into_rpc())?;
    module.merge(TransactionPayment::new(client.clone()).into_rpc())?;
    module.merge(ExtrinsicAdmissionRpcApiServer::into_rpc(
        ExtrinsicAdmissionRpcApiImpl {
            client: client.clone(),
            pool,
            rate_limiter: rate_limiter.clone(),
        },
    ))?;

    if rpc_config.enable_cerulea_extensions {
        let chain_api = ChainApiImpl {
            client: client.clone(),
            rate_limiter: rate_limiter.clone(),
        };
        module.merge(ChainApiServer::into_rpc(chain_api))?;

        // Register DCF RPC handler
        let dcf_api = DcfRpcApiImpl::new(client.clone(), rpc_config.clone());
        module.merge(DcfRpcApiServer::into_rpc(dcf_api))?;

        // Register Cerulea Unified RPC handler
        let cerulea_api = CeruleaRpcApiImpl::new(client.clone(), rpc_config.clone());
        module.merge(CeruleaRpcApiServer::into_rpc(cerulea_api))?;

        // Register Registry RPC handler
        let commit_api = CommitRpcApiImpl::new(client.clone(), rpc_config.clone());
        module.merge(CommitRpcApiServer::into_rpc(commit_api))?;

        // Register the platform reading surface. Cerulea Explorer,
        // Cerulea Dashboard and the Cerulea APIs chain client read the
        // sixteen platform modules through it.
        let platform_api =
            crate::platform_rpc::CeruleaPlatformRpc::new(client.clone(), rpc_config.clone());
        module.merge(crate::platform_rpc::CeruleaPlatformRpcApiServer::into_rpc(
            platform_api,
        ))?;

        // Register Fork Detection RPC handler
        let fork_api =
            ForkDetectionRpcApiImpl::<C, FullBackend>::new(client.clone(), rpc_config.clone());
        module.merge(ForkDetectionRpcApiServer::into_rpc(fork_api))?;
    }

    Ok(module)
}

/// The Trust Score of one validator from its two components and the two
/// consensus weights.
///
/// Each component counts in proportion to its weight. A chain carrying two
/// zero weights defines no score, so the read answers with an error naming
/// the fix. The arithmetic saturates, so a large score never wraps.
pub fn weighted_trust(
    standing_score: u64,
    service_score: u64,
    standing_weight: u64,
    service_weight: u64,
) -> Result<u64, jsonrpsee::types::ErrorObjectOwned> {
    let weights = standing_weight.saturating_add(service_weight);
    if weights == 0 {
        return Err(jsonrpsee::types::ErrorObjectOwned::owned(
            -32000,
            "The chain holds two zero consensus weights, so the Trust Score has no value.              Raise one weight above zero through a governance proposal.",
            None::<()>,
        ));
    }
    let weighted = standing_score
        .saturating_mul(standing_weight)
        .saturating_add(service_score.saturating_mul(service_weight));
    Ok(weighted / weights)
}

#[cfg(test)]
mod trust_tests {
    use super::weighted_trust;

    #[test]
    fn each_component_counts_in_proportion_to_its_weight() {
        assert_eq!(weighted_trust(80, 40, 1, 1).expect("defined"), 60);
        assert_eq!(weighted_trust(80, 40, 3, 1).expect("defined"), 70);
        assert_eq!(weighted_trust(80, 40, 0, 5).expect("defined"), 40);
        assert_eq!(weighted_trust(80, 40, 5, 0).expect("defined"), 80);
    }

    #[test]
    fn two_zero_weights_answer_with_the_fix() {
        let fault = weighted_trust(80, 40, 0, 0).expect_err("no score is defined");
        assert_eq!(fault.code(), -32000);
        assert!(fault
            .message()
            .ends_with("Raise one weight above zero through a governance proposal."));
    }

    #[test]
    fn a_large_score_saturates_rather_than_wrapping() {
        let held = weighted_trust(u64::MAX, u64::MAX, 2, 2).expect("defined");
        assert_eq!(held, u64::MAX / 4);
    }
}
