//! Unit tests for `crate::types` codec round-trips and metrics saturation.

use crate::types::{
    AuthorSelectionMode, EpochConfig, ImportResult, ValidatorInfo, ValidatorMetrics,
};
use codec::{Decode, Encode};
use sp_core::ed25519::Public;
use sp_core::H256;

#[test]
fn epoch_config_scale_round_trips() {
    let cfg = EpochConfig {
        epoch_length: 100,
        min_validators: 4,
        max_validators: 100,
    };
    let bytes = cfg.encode();
    let decoded = EpochConfig::decode(&mut &bytes[..]).expect("decodes");
    assert_eq!(decoded.epoch_length, 100);
    assert_eq!(decoded.min_validators, 4);
    assert_eq!(decoded.max_validators, 100);
}

#[test]
fn validator_info_scale_round_trips() {
    let info = ValidatorInfo {
        account_id: Public::from_raw([9u8; 32]),
        performance_score: 88,
        blocks_produced: 40,
        blocks_missed: 2,
    };
    let bytes = info.encode();
    let decoded = ValidatorInfo::decode(&mut &bytes[..]).expect("decodes");
    assert_eq!(decoded.account_id, Public::from_raw([9u8; 32]));
    assert_eq!(decoded.performance_score, 88);
    assert_eq!(decoded.blocks_produced, 40);
    assert_eq!(decoded.blocks_missed, 2);
}

#[test]
fn author_selection_mode_round_trips() {
    for mode in [AuthorSelectionMode::RoundRobin, AuthorSelectionMode::PerformanceBased] {
        let encoded = mode.encode();
        let decoded = AuthorSelectionMode::decode(&mut &encoded[..]).expect("decodes");
        assert_eq!(format!("{:?}", decoded), format!("{:?}", mode));
    }
}

#[test]
fn validator_metrics_saturates_without_overflow() {
    let mut m = ValidatorMetrics {
        blocks_produced: u32::MAX,
        blocks_validated: u32::MAX,
        uptime: 50,
        total_blocks: 100,
        total_missed: 1,
        failed_blocks: 0,
    };
    m.update_validator_score(Public::from_raw([1u8; 32]), 95);
    assert_eq!(m.blocks_produced, u32::MAX);
    assert_eq!(m.blocks_validated, u32::MAX);
    assert_eq!(m.uptime, 95);
}

#[test]
fn import_result_variants_format_cleanly() {
    let hash = H256::repeat_byte(0xAA);
    let imported: ImportResult<cerulea_runtime::opaque::Block> = ImportResult::Imported(hash);
    let exists: ImportResult<cerulea_runtime::opaque::Block> = ImportResult::AlreadyInChain(hash);
    let rejected: ImportResult<cerulea_runtime::opaque::Block> =
        ImportResult::Rejected(hash, "invalid seal".into());

    assert!(format!("{:?}", imported).contains("Imported"));
    assert!(format!("{:?}", exists).contains("AlreadyInChain"));
    assert!(format!("{:?}", rejected).contains("invalid seal"));
}
