//! Unit tests for `crate::error::ConsensusError`.

use crate::error::{ConsensusError, ConsensusResult};
use sp_core::crypto::AccountId32;

#[test]
fn consensus_error_display_messages_are_clear_and_non_empty() {
    let cases = vec![
        (ConsensusError::BlockValidation("bad root".into()), "Block validation failed: bad root"),
        (ConsensusError::EpochTransition("stale epoch".into()), "Epoch transition failed: stale epoch"),
        (ConsensusError::AuthorSelection("empty set".into()), "Author selection failed: empty set"),
        (ConsensusError::BlockImport("unknown parent".into()), "Block import failed: unknown parent"),
        (ConsensusError::Finality("quorum missed".into()), "Finality error: quorum missed"),
        (ConsensusError::ValidatorSet("below floor".into()), "Validator set error: below floor"),
        (ConsensusError::InvalidAuthor("unsealed".into()), "Invalid block author: unsealed"),
        (ConsensusError::ValidatorSetUpdate("locked".into()), "Validator set update failed: locked"),
        (ConsensusError::Metrics("duplicate".into()), "Metrics error: duplicate"),
        (ConsensusError::Internal("channel closed".into()), "Internal error: channel closed"),
        (ConsensusError::Proposer("timeout".into()), "Proposer error: timeout"),
        (ConsensusError::FinalityCheck("divergence".into()), "Finality check failed: divergence"),
        (ConsensusError::BlockProduction("missed slot".into()), "Block production failed: missed slot"),
        (ConsensusError::RuntimeApiError("version".into()), "Runtime API error: version"),
    ];

    for (err, expected) in cases {
        assert_eq!(err.to_string(), expected);
    }
}

#[test]
fn author_mismatch_error_reports_block_and_accounts() {
    let expected_acct = AccountId32::new([1u8; 32]);
    let actual_acct = AccountId32::new([2u8; 32]);
    let err = ConsensusError::AuthorMismatch {
        block_number: 42,
        expected: Some(expected_acct),
        actual: actual_acct,
    };
    let rendered = err.to_string();
    assert!(rendered.contains("Block author mismatch"));
    assert!(rendered.contains("for block 42"));
}

#[test]
fn consensus_result_alias_handles_ok_and_err() {
    let ok: ConsensusResult<u32> = Ok(7);
    assert_eq!(ok.unwrap(), 7);

    let err: ConsensusResult<u32> = Err(ConsensusError::Internal("boom".into()));
    assert!(err.is_err());
}
