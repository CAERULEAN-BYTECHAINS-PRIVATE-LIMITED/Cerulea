//! Comprehensive tests for the Cerulea Runtime
//!
//! This module contains integration tests that verify the entire runtime
//! works correctly with all pallets integrated together.

use crate::{
    mock::{funded_account_id, *},
    Runtime, RuntimeOrigin, System,
};
type DcfPallet = pallet_cerulea_dcf::Pallet<Runtime>;
type RegistryPallet = pallet_cerulea_registry::Pallet<Runtime>;
use codec::Encode;
use frame_support::{assert_noop, assert_ok, traits::Get};

#[cfg(test)]
mod runtime_integration_tests {
    use super::*;

    #[test]
    fn test_runtime_initialization() {
        new_test_ext().execute_with(|| {
            // Verify runtime initializes correctly
            assert_eq!(System::block_number(), 1);

            // Verify DCF pallet is initialized
            let validators = DcfPallet::validator_set();
            assert!(!validators.is_empty());
            assert_eq!(validators.len(), 4);

            // Verify each validator has proper state
            for validator in validators.iter() {
                let state = DcfPallet::validator_states(validator);
                assert!(state.is_some());
            }
        });
    }

    #[test]
    fn test_governance_integration() {
        new_test_ext_for_governance().execute_with(|| {
            let proposer = funded_account_id(1);
            let target = funded_account_id(2);

            // Verify governance mode is enabled
            assert!(DcfPallet::governance_mode_enabled());

            // Test proposal submission
            assert_ok!(DcfPallet::propose_reward_validator(
                RuntimeOrigin::root(),
                proposer.clone(),
                target.clone(),
                1000u128
            ));

            // Verify proposal was created
            assert!(pallet_cerulea_dcf::Proposals::<Runtime>::contains_key(0));

            // A proposal passes once half of the active validators voted and
            // the votes in favour outnumber the votes against. One vote leaves
            // the proposal pending, which the pallet holds.
            assert_ok!(DcfPallet::vote_proposal(
                RuntimeOrigin::signed(proposer.clone()),
                0,
                true
            ));

            let pending = pallet_cerulea_dcf::Proposals::<Runtime>::get(0).unwrap();
            let quorum = (DcfPallet::active_validators().len() as u32 + 1) / 2;
            if quorum > 1 {
                assert_eq!(pending.status, pallet_cerulea_dcf::ProposalStatus::Pending);
            }

            // The remaining active validators vote until the quorum is met.
            for voter in DcfPallet::active_validators() {
                let held = pallet_cerulea_dcf::Proposals::<Runtime>::get(0).unwrap();
                if held.votes_for + held.votes_against >= quorum {
                    break;
                }
                if pallet_cerulea_dcf::ProposalVotes::<Runtime>::contains_key(0, &voter) {
                    continue;
                }
                let now = frame_system::Pallet::<Runtime>::block_number();
                frame_system::Pallet::<Runtime>::set_block_number(now + 2);
                assert_ok!(DcfPallet::vote_proposal(
                    RuntimeOrigin::signed(voter),
                    0,
                    true
                ));
            }

            let approved = pallet_cerulea_dcf::Proposals::<Runtime>::get(0).unwrap();
            assert_eq!(
                approved.status,
                pallet_cerulea_dcf::ProposalStatus::Approved
            );

            // Test proposal execution
            assert_ok!(DcfPallet::execute_proposal(RuntimeOrigin::root(), 0));

            // Verify proposal reached a terminal execution status
            let proposal = pallet_cerulea_dcf::Proposals::<Runtime>::get(0).unwrap();
            assert!(matches!(
                proposal.status,
                pallet_cerulea_dcf::ProposalStatus::Executed
                    | pallet_cerulea_dcf::ProposalStatus::Failed
            ));
        });
    }

    #[test]
    fn test_epoch_transitions() {
        new_test_ext_for_epochs().execute_with(|| {
            let initial_epoch = DcfPallet::current_epoch();

            // Advance to next epoch
            advance_to_next_epoch();

            // Verify epoch advanced
            let new_epoch = DcfPallet::current_epoch();
            assert!(new_epoch > initial_epoch);

            // Verify validators are still active
            let validators = DcfPallet::validator_set();
            assert!(!validators.is_empty());

            // Verify validator states were updated
            for validator in validators.iter() {
                let state = DcfPallet::validator_states(validator);
                assert!(state.is_some());
            }
        });
    }

    #[test]
    fn test_multi_validator_system() {
        new_test_ext_with_validators(10).execute_with(|| {
            let validators = DcfPallet::validator_set();
            assert_eq!(validators.len(), 10);

            // Test that all validators have proper setup
            for validator in validators.iter() {
                let state = DcfPallet::validator_states(validator);
                assert!(state.is_some());
                assert!(DcfPallet::is_validator_active(validator));
            }
        });
    }

    #[test]
    fn test_runtime_apis() {
        new_test_ext().execute_with(|| {
            let validator = funded_account_id(1);

            // Test DCF runtime APIs
            let profile = DcfPallet::get_validator_profile(validator);
            assert!(profile.is_some());

            let validators = DcfPallet::validator_set();
            assert!(!validators.is_empty());

            let active_validators = DcfPallet::active_validators();
            assert!(!active_validators.is_empty());

            let current_epoch = DcfPallet::current_epoch();
            assert_eq!(current_epoch, 0);

            // Test consensus weights
            // The Standing Engine holds the weighting in parts per ten
            // thousand, so the two shares add to ten thousand.
            let pos_weight = DcfPallet::pos_weight();
            let poi_weight = DcfPallet::poi_weight();
            assert_eq!(pos_weight + poi_weight, 10000);
        });
    }

    #[test]
    fn test_system_limits() {
        new_test_ext().execute_with(|| {
            // Test epoch history limits
            let max_history: u32 = <Runtime as pallet_cerulea_dcf::Config>::MaxEpochHistory::get();
            let epoch_histories = pallet_cerulea_dcf::EpochHistories::<Runtime>::get();
            assert!(epoch_histories.len() <= max_history as usize);
        });
    }

    #[test]
    fn test_error_handling() {
        new_test_ext().execute_with(|| {
            let non_validator = funded_account_id(999);

            // The Admission Engine holds the validator set, so an account
            // outside that set reaches no leave request.
            assert_noop!(
                RegistryPallet::leave_validators(RuntimeOrigin::signed(non_validator.clone())),
                pallet_cerulea_registry::Error::<Runtime>::ValidatorNotInSet
            );

            // Only an active validator votes. An account outside the active
            // set is refused before the proposal is read.
            assert_noop!(
                DcfPallet::vote_proposal(RuntimeOrigin::signed(non_validator.clone()), 999, true),
                pallet_cerulea_dcf::Error::<Runtime>::NotValidator
            );

            // An active validator voting on a proposal that does not exist
            // reaches the proposal check.
            let voter = DcfPallet::active_validators()[0].clone();
            assert_noop!(
                DcfPallet::vote_proposal(RuntimeOrigin::signed(voter), 999, true),
                pallet_cerulea_dcf::Error::<Runtime>::ProposalNotApproved
            );
        });
    }

    #[test]
    fn test_performance_under_load() {
        new_test_ext_for_scenario(TestScenario::StressTest).execute_with(|| {
            let validators = DcfPallet::validator_set();
            assert_eq!(validators.len(), 50);

            // Test system performance with many validators
            use std::time::Instant;
            let start = Instant::now();

            // Perform operations on all validators
            for validator in validators.iter().take(10) {
                let _ = DcfPallet::update_validator_stake_score(
                    RuntimeOrigin::signed(validator.clone()),
                    validator.clone(),
                );
            }

            let duration = start.elapsed();

            // Should complete quickly even with many validators
            assert!(duration.as_millis() < 1000);

            // Test epoch transition with many validators
            let start = Instant::now();
            advance_to_next_epoch();
            let duration = start.elapsed();

            // Epoch transition should be reasonable even with many validators
            assert!(duration.as_millis() < 5000);
        });
    }

    #[test]
    fn test_runtime_upgrade_compatibility() {
        new_test_ext().execute_with(|| {
            // Test that runtime state is consistent
            let validators = DcfPallet::validator_set();
            let active_validators = DcfPallet::active_validators();

            // All active validators should be in validator set
            for active in active_validators.iter() {
                assert!(validators.contains(active));
            }

            // All validators should have states
            for validator in validators.iter() {
                assert!(DcfPallet::validator_states(validator).is_some());
            }

            // Test storage consistency
            let _current_epoch = DcfPallet::current_epoch();
            let epoch_config = pallet_cerulea_dcf::EpochConfigStorage::<Runtime>::get();

            assert!(epoch_config.blocks_per_epoch > 0);
            assert!(epoch_config.min_stake > 0);
            assert!(epoch_config.max_validators > 0);
        });
    }
}

#[cfg(test)]
mod runtime_benchmark_tests {
    use super::*;

    #[test]
    fn test_benchmark_integration() {
        new_test_ext().execute_with(|| {
            // Test that benchmarking infrastructure works
            let validator = funded_account_id(1);

            // This should not panic and should complete quickly
            let _ = RegistryPallet::join_validators(RuntimeOrigin::signed(validator.clone()), None);
        });
    }
}

#[cfg(test)]
mod runtime_mock_tests {
    use super::*;

    #[test]
    fn test_mock_configurations() {
        // Test basic mock
        new_test_ext().execute_with(|| {
            assert_eq!(System::block_number(), 1);
            assert_eq!(DcfPallet::validator_set().len(), 4);
        });

        // Test multi-validator mock
        new_test_ext_with_validators(20).execute_with(|| {
            assert_eq!(DcfPallet::validator_set().len(), 20);
        });

        // Test governance mock
        new_test_ext_for_governance().execute_with(|| {
            assert!(DcfPallet::governance_mode_enabled());
        });

        // Test epoch mock
        new_test_ext_for_epochs().execute_with(|| {
            let config = pallet_cerulea_dcf::EpochConfigStorage::<Runtime>::get();
            assert_eq!(config.blocks_per_epoch, 100);
        });
    }

    #[test]
    fn test_helper_functions() {
        new_test_ext().execute_with(|| {
            let initial_block = System::block_number();

            // Test block advancement
            advance_blocks(10);
            assert_eq!(System::block_number(), initial_block + 10);
        });
    }
}

// ================================================================================================
// Runtime API Unit Tests
// ================================================================================================

#[cfg(test)]
mod runtime_api_tests {
    use super::*;

    #[test]
    fn test_account_nonce_api() {
        new_test_ext().execute_with(|| {
            let account = funded_account_id(1);

            // Test initial nonce
            let nonce = System::account_nonce(&account);
            assert_eq!(nonce, 0);

            // Increment nonce and test again
            System::inc_account_nonce(&account);
            let new_nonce = System::account_nonce(&account);
            assert_eq!(new_nonce, 1);
        });
    }

    #[test]
    fn test_dcf_api_functions() {
        new_test_ext().execute_with(|| {
            // Test getting all validator scores
            let scores = DcfPallet::get_validators_by_score();

            // Should return a list of (validator, score) pairs
            for (validator, _score) in scores {
                // AccountId should not be empty - just verify we have validators
                assert!(!validator.encode().is_empty());
            }

            // Test getting current epoch
            let _epoch = DcfPallet::current_epoch();

            // Test getting consensus weights
            let pos_weight = DcfPallet::pos_weight();
            let poi_weight = DcfPallet::poi_weight();

            // The Standing Engine holds the weighting in parts per ten
            // thousand, so the two shares add to ten thousand.
            assert!(pos_weight > 0);
            assert!(poi_weight > 0);
            assert_eq!(pos_weight + poi_weight, 10000);
        });
    }

    #[test]
    fn test_dcf_validator_functions() {
        new_test_ext().execute_with(|| {
            let validator = funded_account_id(1);

            // Test checking if validator is active
            let _is_active = DcfPallet::is_validator_active(&validator);

            // Test getting validator participation
            let (_authored, _missed) = DcfPallet::validator_participation(&validator);
        });
    }

    #[test]
    fn test_dcf_system_functions() {
        new_test_ext().execute_with(|| {
            // Test getting total validators count
            let _count = DcfPallet::get_total_validators_count();

            // The set information call answers with the seated count, the
            // active count and the ceiling the deployment published.
            let (seated, active, ceiling) = DcfPallet::get_validator_set_info();

            assert!(active <= seated, "Every active validator holds a seat");
            assert!(
                seated <= ceiling,
                "The seated count stays inside the ceiling"
            );
            assert!(ceiling > 0, "The deployment publishes a ceiling");

            // Test getting governance mode
            let _governance_enabled = DcfPallet::get_governance_mode();
        });
    }

    #[test]
    fn test_registry_finality_functions() {
        new_test_ext().execute_with(|| {
            // The validator registry owns finality. The framework pallet
            // carries no finality marker of its own.
            let finalized = RegistryPallet::finalized_block_number();
            let current = System::block_number();
            assert!(finalized <= current);

            let info = RegistryPallet::get_finality_info(1);
            if let Some(checkpoint) = info.finalized_by_checkpoint {
                assert!(checkpoint <= current);
            }
        });
    }

    #[test]
    fn test_cross_pallet_api_consistency() {
        new_test_ext().execute_with(|| {
            // Test that APIs return consistent data across pallets
            let validator = funded_account_id(1);

            // Get validator from different APIs
            let dcf_active = DcfPallet::is_validator_active(&validator);
            let dcf_validators = DcfPallet::active_validators();

            // If validator is active in DCF, it should be in the active list
            if dcf_active {
                assert!(dcf_validators.contains(&validator));
            }

            // Validator lists should be consistent
        });
    }

    #[test]
    fn test_api_error_handling() {
        new_test_ext().execute_with(|| {
            let invalid_validator = funded_account_id(999999);

            // Test that APIs handle invalid validators gracefully
            let is_active = DcfPallet::is_validator_active(&invalid_validator);
            assert!(!is_active);
        });
    }

    #[test]
    fn test_api_edge_cases() {
        new_test_ext().execute_with(|| {
            // Test APIs with edge case inputs

            // Test with block number 0
            let _zero = RegistryPallet::get_finality_info(0);

            // Test finality with edge cases
            let finalized = RegistryPallet::finalized_block_number();
            assert!(finalized <= System::block_number());

            // If we reach here, all edge cases were handled gracefully
        });
    }

    #[test]
    fn test_api_performance() {
        new_test_ext().execute_with(|| {
            // Test API performance with multiple validators
            let validators = DcfPallet::active_validators();

            // Test that getting scores for all validators doesn't panic
            for validator in validators.iter().take(10) {
                // Limit to 10 for test performance
                let _ = DcfPallet::validator_participation(validator);
            }

            // Test bulk operations
            let _all_scores = DcfPallet::get_validators_by_score();

            // Should complete without issues
        });
    }
}
