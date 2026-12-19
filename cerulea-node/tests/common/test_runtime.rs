// Test runtime builder for integration testing
//
// This module provides utilities for creating and setting test blockchain
// instances with specific validator sets, stakes, and consensus parameters.

#![allow(dead_code)]

use crate::common::config::TestConfig;
use cerulea_runtime::{AccountId, Balance};

/// Builder for creating test runtime instances
///
/// Provides a fluent interface for setting test blockchain instances
/// with specific validator sets, stakes, scores, and consensus parameters.
pub struct TestRuntimeBuilder {
    config: TestConfig,
}

impl TestRuntimeBuilder {
    /// Create a new test runtime builder with default start values
    pub fn new() -> Self {
        Self {
            config: TestConfig::default(),
        }
    }

    /// Set the validator list for the test runtime
    pub fn with_validators(mut self, validators: Vec<AccountId>) -> Self {
        self.config.validators = validators;
        self
    }

    /// Set the initial stakes for validators
    pub fn with_stakes(mut self, stakes: Vec<(AccountId, Balance)>) -> Self {
        self.config.stakes = stakes;
        self
    }

    /// Set the initial standing scores for validators
    pub fn with_standing_scores(mut self, scores: Vec<(AccountId, u32)>) -> Self {
        self.config.standing_scores = scores;
        self
    }

    /// Set the initial service/performance scores for validators
    pub fn with_service_scores(mut self, scores: Vec<(AccountId, u32)>) -> Self {
        self.config.service_scores = scores;
        self
    }

    /// Set the initial custody proof scores for validators
    pub fn with_custody_scores(mut self, scores: Vec<(AccountId, u32)>) -> Self {
        self.config.custody_scores = scores;
        self
    }

    /// Set the initial verification sampling scores for validators
    pub fn with_sampling_scores(mut self, scores: Vec<(AccountId, u32)>) -> Self {
        self.config.sampling_scores = scores;
        self
    }

    /// Set the Trust Score weights for standing and service components
    pub fn with_consensus_weights(mut self, standing_weight: u64, service_weight: u64) -> Self {
        self.config.consensus_weights = (standing_weight, service_weight);
        self
    }

    /// Set the epoch length in blocks
    pub fn with_epoch_length(mut self, epoch_length: u32) -> Self {
        self.config.epoch_length = epoch_length;
        self
    }

    /// Enable or disable Cerulea RPC extensions
    pub fn with_cerulea_extensions(mut self, enabled: bool) -> Self {
        self.config.enable_cerulea_extensions = enabled;
        self
    }

    /// Build the test client with the set parameters
    ///
    /// Note: This is a placeholder implementation. In a full implementation,
    /// this would create an actual Substrate test client with the set
    /// genesis state and runtime parameters.
    pub fn build(self) -> TestClient {
        TestClient::new(self.config)
    }
}

impl Default for TestRuntimeBuilder {
    fn default() -> Self {
        Self::new()
    }
}

/// Test client wrapper for blockchain testing
///
/// Provides a simplified interface for interacting with test blockchain
/// instances, including RPC calls and Runtime API access.
pub struct TestClient {
    config: TestConfig,
    current_block: u32,
    current_epoch: u32,
}

impl TestClient {
    /// Create a new test client with the given start values
    pub fn new(config: TestConfig) -> Self {
        Self {
            config,
            current_block: 1,
            current_epoch: 1,
        }
    }

    /// Get the current start values
    pub fn config(&self) -> &TestConfig {
        &self.config
    }

    /// Get the current block number
    pub fn current_block(&self) -> u32 {
        self.current_block
    }

    /// Get the current epoch number
    pub fn current_epoch(&self) -> u32 {
        self.current_epoch
    }

    /// Advance to the next block
    pub fn advance_block(&mut self) {
        self.current_block += 1;

        // Check if we need to advance the epoch
        if self.current_block % self.config.epoch_length == 0 {
            self.current_epoch += 1;
        }
    }

    /// Advance to a specific block number
    pub fn advance_to_block(&mut self, block_number: u32) {
        if block_number > self.current_block {
            self.current_block = block_number;
            self.current_epoch = (block_number / self.config.epoch_length) + 1;
        }
    }

    /// Get validator stake by account
    pub fn get_validator_stake(&self, validator: &AccountId) -> Option<Balance> {
        self.config
            .stakes
            .iter()
            .find(|(account, _)| account == validator)
            .map(|(_, stake)| *stake)
    }

    /// Get validator standing score by account
    pub fn get_validator_standing_score(&self, validator: &AccountId) -> Option<u32> {
        self.config
            .standing_scores
            .iter()
            .find(|(account, _)| account == validator)
            .map(|(_, score)| *score)
    }

    /// Get validator service/performance score by account
    pub fn get_validator_service_score(&self, validator: &AccountId) -> Option<u32> {
        self.config
            .service_scores
            .iter()
            .find(|(account, _)| account == validator)
            .map(|(_, score)| *score)
    }

    /// Get validator custody proof score by account
    pub fn get_validator_custody_score(&self, validator: &AccountId) -> Option<u32> {
        self.config
            .custody_scores
            .iter()
            .find(|(account, _)| account == validator)
            .map(|(_, score)| *score)
    }

    /// Get validator verification sampling score by account
    pub fn get_validator_sampling_score(&self, validator: &AccountId) -> Option<u32> {
        self.config
            .sampling_scores
            .iter()
            .find(|(account, _)| account == validator)
            .map(|(_, score)| *score)
    }

    /// Calculate trust score for a validator (40% standing, 30% performance, 20% custody, 10% sampling)
    pub fn calculate_trust_score(&self, validator: &AccountId) -> Option<u64> {
        let standing = self.get_validator_standing_score(validator)? as u64;
        let performance = self.get_validator_service_score(validator)? as u64;
        let custody = self
            .get_validator_custody_score(validator)
            .map(u64::from)
            .unwrap_or(performance);
        let sampling = self
            .get_validator_sampling_score(validator)
            .map(u64::from)
            .unwrap_or(performance);

        Some((standing * 40 + performance * 30 + custody * 20 + sampling * 10) / 100)
    }

    /// Check if a validator is active
    pub fn is_validator_active(&self, validator: &AccountId) -> bool {
        self.config.validators.contains(validator)
    }

    /// Get all active validators
    pub fn get_active_validators(&self) -> &[AccountId] {
        &self.config.validators
    }

    /// Get consensus weights
    pub fn get_consensus_weights(&self) -> (u64, u64) {
        self.config.consensus_weights
    }

    /// Check if Cerulea extensions are enabled
    pub fn cerulea_extensions_enabled(&self) -> bool {
        self.config.enable_cerulea_extensions
    }
}

/// Helper function to create a test client with validators and stakes
///
/// Convenience function for common test scenarios where you need a test client
/// with specific validators and their corresponding stakes.
pub fn create_test_client_with_validators(
    validators: Vec<AccountId>,
    stakes: Vec<(AccountId, Balance)>,
) -> TestClient {
    TestRuntimeBuilder::new()
        .with_validators(validators)
        .with_stakes(stakes)
        .build()
}

/// Helper function to create a test client with full validator start values
///
/// Convenience function for creating a test client with validators, stakes,
/// and both standing and service/performance scores set.
pub fn create_test_client_with_full_config(
    validators: Vec<AccountId>,
    stakes: Vec<(AccountId, Balance)>,
    standing_scores: Vec<(AccountId, u32)>,
    service_scores: Vec<(AccountId, u32)>,
) -> TestClient {
    TestRuntimeBuilder::new()
        .with_validators(validators)
        .with_stakes(stakes)
        .with_standing_scores(standing_scores)
        .with_service_scores(service_scores)
        .build()
}

/// Test scenario builder for common testing patterns
///
/// Provides pre-set test scenarios for common testing situations.
pub struct TestScenarioBuilder;

impl TestScenarioBuilder {
    /// Create a healthy consensus scenario with 3+ validators
    pub fn healthy_consensus() -> TestClient {
        use sp_core::crypto::AccountId32;

        let validators = vec![
            AccountId32::from([1u8; 32]),
            AccountId32::from([2u8; 32]),
            AccountId32::from([3u8; 32]),
            AccountId32::from([4u8; 32]),
        ];

        let stakes = validators
            .iter()
            .enumerate()
            .map(|(i, validator)| (validator.clone(), (i as u128 + 1) * 1000))
            .collect();

        let standing_scores = validators
            .iter()
            .enumerate()
            .map(|(i, validator)| (validator.clone(), 80 + (i as u32 * 5)))
            .collect();

        let service_scores = validators
            .iter()
            .enumerate()
            .map(|(i, validator)| (validator.clone(), 75 + (i as u32 * 5)))
            .collect();

        create_test_client_with_full_config(validators, stakes, standing_scores, service_scores)
    }

    /// Create a degraded consensus scenario with 1-2 validators
    pub fn degraded_consensus() -> TestClient {
        use sp_core::crypto::AccountId32;

        let validators = vec![AccountId32::from([1u8; 32]), AccountId32::from([2u8; 32])];

        let stakes = vec![
            (validators[0].clone(), 1000u128),
            (validators[1].clone(), 2000u128),
        ];

        let standing_scores = vec![
            (validators[0].clone(), 85u32),
            (validators[1].clone(), 90u32),
        ];

        let service_scores = vec![
            (validators[0].clone(), 80u32),
            (validators[1].clone(), 85u32),
        ];

        create_test_client_with_full_config(validators, stakes, standing_scores, service_scores)
    }

    /// Create a critical consensus scenario with 0 active validators
    pub fn critical_consensus() -> TestClient {
        TestRuntimeBuilder::new()
            .with_validators(vec![]) // No active validators
            .build()
    }

    /// Create a scenario with custom Trust Score weights
    pub fn custom_weights(standing_weight: u64, service_weight: u64) -> TestClient {
        use sp_core::crypto::AccountId32;

        let validators = vec![
            AccountId32::from([1u8; 32]),
            AccountId32::from([2u8; 32]),
            AccountId32::from([3u8; 32]),
        ];

        TestRuntimeBuilder::new()
            .with_validators(validators)
            .with_consensus_weights(standing_weight, service_weight)
            .build()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use sp_core::crypto::AccountId32;

    #[test]
    fn test_runtime_builder() {
        let validators = vec![AccountId32::from([1u8; 32])];
        let stakes = vec![(AccountId32::from([1u8; 32]), 1000u128)];

        let client = TestRuntimeBuilder::new()
            .with_validators(validators.clone())
            .with_stakes(stakes.clone())
            .with_consensus_weights(70, 30)
            .build();

        assert_eq!(client.config().validators, validators);
        assert_eq!(client.config().stakes, stakes);
        assert_eq!(client.config().consensus_weights, (70, 30));
    }

    #[test]
    fn test_client_functionality() {
        let validator = AccountId32::from([1u8; 32]);
        let mut client = TestRuntimeBuilder::new()
            .with_validators(vec![validator.clone()])
            .with_stakes(vec![(validator.clone(), 1000u128)])
            .with_standing_scores(vec![(validator.clone(), 90u32)])
            .with_service_scores(vec![(validator.clone(), 80u32)])
            .with_custody_scores(vec![(validator.clone(), 100u32)])
            .with_sampling_scores(vec![(validator.clone(), 70u32)])
            .build();

        assert_eq!(client.current_block(), 1);
        assert_eq!(client.current_epoch(), 1);

        // Test stake retrieval
        assert_eq!(client.get_validator_stake(&validator), Some(1000u128));

        // Test score retrieval
        assert_eq!(client.get_validator_standing_score(&validator), Some(90u32));
        assert_eq!(client.get_validator_service_score(&validator), Some(80u32));
        assert_eq!(client.get_validator_custody_score(&validator), Some(100u32));
        assert_eq!(client.get_validator_sampling_score(&validator), Some(70u32));

        // Test trust score calculation
        // (90 * 40 + 80 * 30 + 100 * 20 + 70 * 10) / 100 = 87
        assert_eq!(client.calculate_trust_score(&validator), Some(87u64));

        // Test validator status
        assert!(client.is_validator_active(&validator));

        // Test block advancement
        client.advance_block();
        assert_eq!(client.current_block(), 2);

        // Test epoch advancement (default epoch length is 100)
        client.advance_to_block(100);
        assert_eq!(client.current_block(), 100);
        assert_eq!(client.current_epoch(), 2);
    }

    #[test]
    fn test_helper_functions() {
        let validators = vec![AccountId32::from([1u8; 32])];
        let stakes = vec![(AccountId32::from([1u8; 32]), 1000u128)];

        let client = create_test_client_with_validators(validators.clone(), stakes.clone());
        assert_eq!(client.config().validators, validators);
        assert_eq!(client.config().stakes, stakes);
    }

    #[test]
    fn test_scenario_builder() {
        let healthy = TestScenarioBuilder::healthy_consensus();
        assert!(healthy.get_active_validators().len() >= 3);

        let degraded = TestScenarioBuilder::degraded_consensus();
        assert!(!degraded.get_active_validators().is_empty());
        assert!(degraded.get_active_validators().len() <= 2);

        let critical = TestScenarioBuilder::critical_consensus();
        assert_eq!(critical.get_active_validators().len(), 0);

        let custom = TestScenarioBuilder::custom_weights(80, 20);
        assert_eq!(custom.get_consensus_weights(), (80, 20));
    }
}
