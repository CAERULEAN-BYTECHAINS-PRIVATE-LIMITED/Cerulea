//! Consensus metrics implementation
//!
//! This module handles tracking and reporting of consensus-related metrics
//! including validator economics, rewards, and slashing data.

use sp_api::ProvideRuntimeApi;
use sp_blockchain::HeaderBackend;
use sp_runtime::traits::Block as BlockTrait;

use pallet_cerulea_dcf::DcfApi;
use prometheus::{
    register_counter_vec_with_registry, register_counter_with_registry,
    register_gauge_vec_with_registry, register_gauge_with_registry,
    register_histogram_vec_with_registry, register_histogram_with_registry, Counter, CounterVec,
    Gauge, GaugeVec, Histogram, HistogramOpts, HistogramVec, Opts, Registry,
};
use std::sync::Arc;
// Remove unused imports - we'll use the runtime types directly in the trait bound


/// Enhanced ConsensusMetrics struct for comprehensive monitoring
#[derive(Clone)]
pub struct ConsensusMetrics {
    /// Number of active validators
    pub active_validators: Gauge,
    /// Current epoch number
    pub current_epoch: Gauge,
    /// Total rewards distributed to validators
    pub total_rewards_distributed: Counter,
    /// Author mismatch counter (Task 8 requirement)
    pub author_mismatch_total: Counter,
    /// Epoch transitions counter (Task 8 requirement)
    pub epoch_transitions_total: Counter,
    /// Validator score gauge vector (Task 8 requirement)
    pub validator_score_gauge: GaugeVec,
    /// Block production time histogram (Task 8 requirement)
    pub block_production_time: Histogram,
    /// RPC request duration histogram vector (Task 8 requirement)
    pub rpc_request_duration: HistogramVec,
}

impl ConsensusMetrics {
    /// Create new ConsensusMetrics with Prometheus registry
    pub fn new(registry: &Registry) -> Result<Self, prometheus::Error> {
        Ok(Self {
            active_validators: register_gauge_with_registry!(
                Opts::new(
                    "cerulea_consensus_active_validators",
                    "Number of active validators in the consensus"
                ),
                registry
            )?,
            current_epoch: register_gauge_with_registry!(
                Opts::new("cerulea_consensus_current_epoch", "Current epoch number"),
                registry
            )?,
            total_rewards_distributed: register_counter_with_registry!(
                Opts::new(
                    "cerulea_consensus_total_rewards_distributed",
                    "Total rewards distributed to validators"
                ),
                registry
            )?,
            // Task 8 requirement: Register author_mismatch_total counter
            author_mismatch_total: register_counter_with_registry!(
                Opts::new(
                    "cerulea_author_mismatch_total",
                    "Total number of author mismatch events"
                ),
                registry
            )?,
            // Task 8 requirement: Register epoch_transitions_total counter
            epoch_transitions_total: register_counter_with_registry!(
                Opts::new(
                    "cerulea_epoch_transitions_total",
                    "Total number of epoch transitions"
                ),
                registry
            )?,
            // Task 8 requirement: Register validator_score_gauge gauge vector
            validator_score_gauge: register_gauge_vec_with_registry!(
                Opts::new("cerulea_validator_score", "Current validator trust scores"),
                &["validator_id"],
                registry
            )?,
            // Task 8 requirement: Register block_production_time histogram
            block_production_time: register_histogram_with_registry!(
                HistogramOpts::new(
                    "cerulea_block_production_time_seconds",
                    "Time taken to produce blocks"
                )
                .buckets(vec![0.1, 0.5, 1.0, 2.0, 5.0, 10.0, 30.0]),
                registry
            )?,
            // Task 8 requirement: Register rpc_request_duration histogram vector
            rpc_request_duration: register_histogram_vec_with_registry!(
                HistogramOpts::new(
                    "cerulea_rpc_request_duration_seconds",
                    "Duration of RPC requests"
                )
                .buckets(vec![0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1.0, 5.0]),
                &["method"],
                registry
            )?,
        })
    }

    /// Update metrics from runtime state
    pub fn update_from_runtime<B, C>(
        &self,
        client: &Arc<C>,
    ) -> Result<(), Box<dyn std::error::Error + Send + Sync>>
    where
        B: BlockTrait,
        C: ProvideRuntimeApi<B> + HeaderBackend<B>,
        C::Api: DcfApi<B, sp_runtime::AccountId32, u128, u32>,
    {
        let best_hash = client.info().best_hash;
        let api = client.runtime_api();

        // Update active validators count
        let active_validators = api
            .get_active_validators(best_hash)
            .map_err(|e| format!("Failed to get active validators: {:?}", e))?;
        self.active_validators.set(active_validators.len() as f64);

        // Update current epoch
        let current_epoch = api
            .get_current_epoch(best_hash)
            .map_err(|e| format!("Failed to get current epoch: {:?}", e))?;
        self.current_epoch.set(current_epoch as f64);

        // Task 8 requirement: Update validator scores
        if let Err(e) = self.update_validator_scores(client) {
            log::warn!("Failed to update validator score metrics: {}", e);
        }

        Ok(())
    }

    /// Record reward distribution
    pub fn record_reward_distribution(&self, amount: u128) {
        self.total_rewards_distributed.inc_by(amount as f64);
    }

    /// Update active validators count manually
    pub fn update_active_validators(&self, count: u64) {
        self.active_validators.set(count as f64);
    }

    /// Update current epoch manually
    pub fn update_current_epoch(&self, epoch: u32) {
        self.current_epoch.set(epoch as f64);
    }

    // Task 8 requirement: Methods to update new metrics on relevant events

    /// Record author mismatch event
    pub fn record_author_mismatch(&self) {
        self.author_mismatch_total.inc();
    }

    /// Record epoch transition event
    pub fn record_epoch_transition(&self) {
        self.epoch_transitions_total.inc();
    }

    /// Update validator score gauge
    pub fn update_validator_score(&self, validator_id: &str, score: f64) {
        self.validator_score_gauge
            .with_label_values(&[validator_id])
            .set(score);
    }

    /// Update validator scores for all validators
    pub fn update_validator_scores<B, C>(
        &self,
        client: &Arc<C>,
    ) -> Result<(), Box<dyn std::error::Error + Send + Sync>>
    where
        B: BlockTrait,
        C: ProvideRuntimeApi<B> + HeaderBackend<B>,
        C::Api: DcfApi<B, sp_runtime::AccountId32, u128, u32>,
    {
        let best_hash = client.info().best_hash;
        let api = client.runtime_api();

        // Get validator scores from runtime
        let validator_scores = api
            .get_validator_scores(best_hash)
            .map_err(|e| format!("Failed to get validator scores: {:?}", e))?;

        // Update gauge for each validator
        for (validator, score) in validator_scores {
            let validator_id = format!("{:?}", validator);
            self.update_validator_score(&validator_id, score as f64);
        }

        Ok(())
    }

    /// Record block production time
    pub fn record_block_production_time(&self, duration_seconds: f64) {
        self.block_production_time.observe(duration_seconds);
    }

    /// Record RPC request duration
    pub fn record_rpc_request_duration(&self, method: &str, duration_seconds: f64) {
        self.rpc_request_duration
            .with_label_values(&[method])
            .observe(duration_seconds);
    }
}

/// Commit Engine metrics for Prometheus
#[derive(Clone)]
pub struct CommitMetrics {
    /// Current finalized block number
    pub commit_finalized_block_number: Gauge,
    /// Total votes received per round
    pub commit_votes_received_total: CounterVec,
    /// Accumulated weight per block hash
    pub commit_accumulated_weight: GaugeVec,
    /// Vote rejections by reason
    pub commit_vote_rejections_total: CounterVec,
    /// Finality latency from checkpoint to finalization
    pub commit_finality_latency_seconds: Histogram,
    /// Double vote detections
    pub commit_double_votes_detected_total: Counter,
}

impl CommitMetrics {
    /// Create new Commit Engine metrics
    pub fn new(registry: &Registry) -> Result<Self, prometheus::Error> {
        Ok(Self {
            commit_finalized_block_number: register_gauge_with_registry!(
                Opts::new(
                    "commit_finalized_block_number",
                    "Current finalized block number in Commit Engine"
                ),
                registry
            )?,
            commit_votes_received_total: register_counter_vec_with_registry!(
                Opts::new(
                    "commit_votes_received_total",
                    "Total Commit Engine votes received per round"
                ),
                &["round"],
                registry
            )?,
            commit_accumulated_weight: register_gauge_vec_with_registry!(
                Opts::new(
                    "commit_accumulated_weight",
                    "Accumulated voting weight per block hash"
                ),
                &["block_hash"],
                registry
            )?,
            commit_vote_rejections_total: register_counter_vec_with_registry!(
                Opts::new(
                    "commit_vote_rejections_total",
                    "Total Commit Engine vote rejections by reason"
                ),
                &["reason"],
                registry
            )?,
            commit_finality_latency_seconds: register_histogram_with_registry!(
                HistogramOpts::new(
                    "commit_finality_latency_seconds",
                    "Time from checkpoint to finalization"
                )
                .buckets(vec![1.0, 2.0, 5.0, 10.0, 20.0, 30.0, 60.0, 120.0]),
                registry
            )?,
            commit_double_votes_detected_total: register_counter_with_registry!(
                Opts::new(
                    "commit_double_votes_detected_total",
                    "Total double vote detections"
                ),
                registry
            )?,
        })
    }

    /// Update finalized block number
    pub fn update_finalized_block_number(&self, block_number: u32) {
        self.commit_finalized_block_number.set(block_number as f64);
    }

    /// Record vote reception for a round
    pub fn record_vote_received(&self, round: u32) {
        self.commit_votes_received_total
            .with_label_values(&[&round.to_string()])
            .inc();
    }

    /// Update accumulated weight for a block hash
    pub fn update_accumulated_weight(&self, block_hash: &str, weight: u128) {
        self.commit_accumulated_weight
            .with_label_values(&[block_hash])
            .set(weight as f64);
    }

    /// Record vote rejection with reason
    pub fn record_vote_rejection(&self, reason: &str) {
        self.commit_vote_rejections_total
            .with_label_values(&[reason])
            .inc();
    }

    /// Record finality latency
    pub fn record_finality_latency(&self, latency_seconds: f64) {
        self.commit_finality_latency_seconds.observe(latency_seconds);
    }

    /// Record double vote detection
    pub fn record_double_vote_detection(&self) {
        self.commit_double_votes_detected_total.inc();
    }
}

