use super::*;

#[test]
fn test_valid_configuration() {
    let config = CommitPolicyConfig {
        finality_checkpoint_interval: 10,
        finality_threshold: Perbill::from_percent(67),
        score_weight_factor: 1000,
        vote_retention_rounds: 2,
    };

    assert!(config.validate().is_ok());
}

#[test]
fn test_invalid_checkpoint_interval_zero() {
    let config = CommitPolicyConfig {
        finality_checkpoint_interval: 0,
        finality_threshold: Perbill::from_percent(67),
        score_weight_factor: 1000,
        vote_retention_rounds: 2,
    };

    let result = config.validate();
    assert!(result.is_err());
    let err = result.unwrap_err();
    assert_eq!(err.parameter, "FinalityCheckpointInterval");
}

#[test]
fn test_invalid_threshold_too_low() {
    let config = CommitPolicyConfig {
        finality_checkpoint_interval: 10,
        finality_threshold: Perbill::from_percent(49),
        score_weight_factor: 1000,
        vote_retention_rounds: 2,
    };

    let result = config.validate();
    assert!(result.is_err());
    let err = result.unwrap_err();
    assert_eq!(err.parameter, "FinalityThreshold");
}

#[test]
fn test_invalid_score_weight_factor_zero() {
    let config = CommitPolicyConfig {
        finality_checkpoint_interval: 10,
        finality_threshold: Perbill::from_percent(67),
        score_weight_factor: 0,
        vote_retention_rounds: 2,
    };

    let result = config.validate();
    assert!(result.is_err());
    let err = result.unwrap_err();
    assert_eq!(err.parameter, "ScoreWeightFactor");
}

#[test]
fn test_invalid_vote_retention_rounds_zero() {
    let config = CommitPolicyConfig {
        finality_checkpoint_interval: 10,
        finality_threshold: Perbill::from_percent(67),
        score_weight_factor: 1000,
        vote_retention_rounds: 0,
    };

    let result = config.validate();
    assert!(result.is_err());
    let err = result.unwrap_err();
    assert_eq!(err.parameter, "VoteRetentionRounds");
}

#[test]
fn test_threshold_at_boundary_50_percent() {
    let config = CommitPolicyConfig {
        finality_checkpoint_interval: 10,
        finality_threshold: Perbill::from_percent(50),
        score_weight_factor: 1000,
        vote_retention_rounds: 2,
    };

    assert!(config.validate().is_ok());
}

#[test]
fn test_threshold_at_boundary_100_percent() {
    let config = CommitPolicyConfig {
        finality_checkpoint_interval: 10,
        finality_threshold: Perbill::from_percent(100),
        score_weight_factor: 1000,
        vote_retention_rounds: 2,
    };

    assert!(config.validate().is_ok());
}
