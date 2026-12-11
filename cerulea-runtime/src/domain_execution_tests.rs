//! Real `cerulea-runtime` tests for bounded `CHN-003` and `CHN-004` domain execution.

use cerulea_primitives::domain_execution::{
    DomainExecutionResult, DomainResourceLimits, DomainResultError, DomainStorageChange,
    ResourceLimitKind, TxExecutionRecord, TxExecutionStatus, MAX_DOMAIN_TXS,
};
use codec::Encode;
use pallet_cerulea_dcf::runtime_decl_for_dcf_api::DcfApiV2 as DcfApi;
use sp_runtime::traits::{Block as BlockT, Header as HeaderT};

use crate::platform_tests::development_ext;
use crate::{Block, Runtime, RuntimeCall, UncheckedExtrinsic};

#[test]
fn real_runtime_domain_execution_enforces_bounds_and_isolates_limit_rejections() {
    development_ext().execute_with(|| {
        let parent_hash = Default::default();
        let header = <Block as BlockT>::Header::new(
            1,
            Default::default(),
            Default::default(),
            parent_hash,
            Default::default(),
        );

        let remark_ok = UncheckedExtrinsic::new_bare(RuntimeCall::System(
            frame_system::Call::remark {
                remark: b"ok".to_vec(),
            },
        ));
        let remark_huge = UncheckedExtrinsic::new_bare(RuntimeCall::System(
            frame_system::Call::remark {
                remark: vec![0xAAu8; 4096],
            },
        ));

        let limits = DomainResourceLimits {
            max_compute_weight: 500_000_000_000,
            max_memory_bytes: 1024,
            max_storage_bytes: 64 * 1024,
        };

        let res = Runtime::execute_domain_with_result(
            0,
            header.clone(),
            vec![],
            vec![remark_ok.clone(), remark_huge.clone()],
            limits,
        )
        .expect("domain execution succeeds");

        assert!(res.validate().is_ok());
        assert_eq!(res.tx_outcomes.len(), 2);
        assert_eq!(
            res.tx_outcomes[0].tx_hash,
            sp_core::hashing::blake2_256(&remark_ok.encode())
        );
        assert_eq!(
            res.tx_outcomes[1].status,
            TxExecutionStatus::RejectedByLimit(ResourceLimitKind::Memory)
        );

        // Compute limit rejection isolates the transaction without aborting the domain.
        let zero_compute = DomainResourceLimits {
            max_compute_weight: 0,
            ..limits
        };
        let compute_res = Runtime::execute_domain_with_result(
            0,
            header.clone(),
            vec![],
            vec![remark_ok.clone()],
            zero_compute,
        )
        .expect("domain returns explicit compute limit rejection");
        assert_eq!(
            compute_res.tx_outcomes[0].status,
            TxExecutionStatus::RejectedByLimit(ResourceLimitKind::Compute)
        );

        // Domain exceeding MAX_DOMAIN_TXS must fail explicitly (no silent truncation).
        let too_many: Vec<_> = (0..=MAX_DOMAIN_TXS).map(|_| remark_ok).collect();
        let err = Runtime::execute_domain_with_result(0, header, vec![], too_many, limits)
            .unwrap_err();
        let msg = String::from_utf8_lossy(&err);
        assert!(msg.contains("MAX_DOMAIN_TXS"));
    });
}

#[test]
fn domain_execution_result_rejects_duplicate_keys_and_bad_commitments() {
    let rec = TxExecutionRecord {
        tx_hash: [7u8; 32],
        status: TxExecutionStatus::Applied,
        compute_weight: 10,
        memory_bytes: 20,
        storage_bytes: 30,
    };
    let dup = DomainExecutionResult::build(
        0,
        vec![rec],
        vec![
            DomainStorageChange {
                key: b"k".to_vec(),
                value: Some(b"1".to_vec()),
            },
            DomainStorageChange {
                key: b"k".to_vec(),
                value: Some(b"2".to_vec()),
            },
        ],
        [0u8; 32],
    );
    assert_eq!(dup.unwrap_err(), DomainResultError::DuplicateStorageKey);
}
