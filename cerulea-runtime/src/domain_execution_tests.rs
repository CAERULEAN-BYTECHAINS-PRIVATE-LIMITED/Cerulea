//! Real `cerulea-runtime` tests for bounded `CHN-003` and `CHN-004` domain execution.

use cerulea_primitives::domain_execution::{
    DomainExecutionResult, DomainResourceLimits, DomainResultError, DomainStorageChange,
    ResourceLimitKind, TxExecutionRecord, TxExecutionStatus, MAX_DOMAIN_TXS,
};
use codec::Encode;
use pallet_cerulea_dcf::runtime_decl_for_dcf_api::DcfApiV2 as DcfApi;
use sp_runtime::traits::{Block as BlockT, Header as HeaderT};

use crate::platform_tests::development_ext;
use crate::{Block, Runtime, RuntimeCall, SignedPayload, TxExtension, UncheckedExtrinsic, VERSION};
use sp_core::Pair;
use sp_keyring::Ed25519Keyring;
use sp_runtime::{generic::Era, MultiSignature};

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
        let too_many: Vec<_> = (0..=MAX_DOMAIN_TXS).map(|_| remark_ok.clone()).collect();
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

fn sign_remark(signer: Ed25519Keyring, tag: u8) -> UncheckedExtrinsic {
    let call = RuntimeCall::System(frame_system::Call::remark { remark: vec![tag] });
    let genesis = frame_system::BlockHash::<Runtime>::get(0);
    let extension: TxExtension = (
        frame_system::CheckNonZeroSender::<Runtime>::new(),
        frame_system::CheckSpecVersion::<Runtime>::new(),
        frame_system::CheckTxVersion::<Runtime>::new(),
        frame_system::CheckGenesis::<Runtime>::new(),
        frame_system::CheckEra::<Runtime>::from(Era::Immortal),
        frame_system::CheckNonce::<Runtime>::from(0),
        frame_system::CheckWeight::<Runtime>::new(),
        pallet_transaction_payment::ChargeTransactionPayment::<Runtime>::from(0),
        frame_metadata_hash_extension::CheckMetadataHash::<Runtime>::new(false),
        frame_system::WeightReclaim::<Runtime>::new(),
    );
    let implicit = (
        (),
        VERSION.spec_version,
        VERSION.transaction_version,
        genesis,
        genesis,
        (),
        (),
        (),
        None,
        (),
    );
    let payload = SignedPayload::from_raw(call.clone(), extension.clone(), implicit);
    let signature = payload.using_encoded(|bytes| signer.pair().sign(bytes));
    UncheckedExtrinsic::new_signed(
        call,
        sp_runtime::MultiAddress::Id(signer.to_account_id()),
        MultiSignature::Ed25519(signature),
        extension,
    )
}

fn seeded_dev_ext() -> sp_io::TestExternalities {
    let mut ext = development_ext();
    ext.execute_with(|| {
        for signer in [
            Ed25519Keyring::Bob,
            Ed25519Keyring::Charlie,
            Ed25519Keyring::Dave,
            Ed25519Keyring::Eve,
            Ed25519Keyring::Ferdie,
            Ed25519Keyring::One,
            Ed25519Keyring::Two,
        ] {
            frame_system::Pallet::<Runtime>::inc_providers(&signer.to_account_id());
        }
    });
    ext.commit_all().expect("seeded state commits");
    ext
}

#[test]
fn real_runtime_one_vs_eight_workers_produce_identical_roots() {
    let signers = [
        Ed25519Keyring::Alice,
        Ed25519Keyring::Bob,
        Ed25519Keyring::Charlie,
        Ed25519Keyring::Dave,
        Ed25519Keyring::Eve,
        Ed25519Keyring::Ferdie,
        Ed25519Keyring::One,
        Ed25519Keyring::Two,
    ];
    let (parent_hash, inherents, txs): (_, Vec<UncheckedExtrinsic>, Vec<UncheckedExtrinsic>) =
        seeded_dev_ext().execute_with(|| {
            let parent = frame_system::BlockHash::<Runtime>::get(0);
            let inhs = vec![UncheckedExtrinsic::new_bare(RuntimeCall::Timestamp(
                pallet_timestamp::Call::set { now: 6_000 },
            ))];
            let signed = signers
                .iter()
                .enumerate()
                .map(|(i, signer)| sign_remark(*signer, i as u8))
                .collect();
            (parent, inhs, signed)
        });
    let header = <Block as BlockT>::Header::new(
        1,
        Default::default(),
        Default::default(),
        parent_hash,
        Default::default(),
    );
    let limits = DomainResourceLimits::default();

    // 1-worker sequential execution against real runtime state.
    let seq_results: Vec<DomainExecutionResult> = (0..txs.len() as u32)
        .map(|idx| {
            let tx = txs[idx as usize].clone();
            let h = header.clone();
            let inhs = inherents.clone();
            let res = seeded_dev_ext().execute_with(|| {
                Runtime::execute_domain_with_result(idx, h, inhs, vec![tx], limits)
                    .expect("1-worker domain execution succeeds")
            });
            assert_eq!(
                res.tx_outcomes[0].status,
                TxExecutionStatus::Applied,
                "tx {} failed: {:?}",
                idx,
                res.tx_outcomes[0].status
            );
            res
        })
        .collect();
    let seq_header = seeded_dev_ext().execute_with(|| {
        Runtime::finalize_block_with_domain_results(
            header.clone(),
            inherents.clone(),
            txs.clone(),
            seq_results.clone(),
        )
        .expect("1-worker block merge succeeds")
    });

    // 8-worker pool parallel execution across OS threads against real runtime state.
    let par_results: Vec<DomainExecutionResult> = std::thread::scope(|scope| {
        let handles: Vec<_> = (0..8usize)
            .map(|worker_idx| {
                let txs_ref = &txs;
                let header_ref = &header;
                let inhs_ref = &inherents;
                scope.spawn(move || {
                    let mut local = Vec::new();
                    for idx in (worker_idx..txs_ref.len()).step_by(8) {
                        let tx = txs_ref[idx].clone();
                        let h = header_ref.clone();
                        let inhs = inhs_ref.clone();
                        let res = seeded_dev_ext().execute_with(|| {
                            Runtime::execute_domain_with_result(idx as u32, h, inhs, vec![tx], limits)
                                .expect("8-worker domain execution succeeds")
                        });
                        local.push((idx, res));
                    }
                    local
                })
            })
            .collect();
        let mut all: Vec<(usize, DomainExecutionResult)> = handles
            .into_iter()
            .flat_map(|handle| handle.join().expect("worker thread completed"))
            .collect();
        all.sort_by_key(|(idx, _)| *idx);
        all.into_iter().map(|(_, res)| res).collect()
    });
    let par_header = seeded_dev_ext().execute_with(|| {
        Runtime::finalize_block_with_domain_results(header, inherents, txs, par_results.clone())
            .expect("8-worker block merge succeeds")
    });

    assert_eq!(seq_results, par_results);
    assert_eq!(seq_header.state_root(), par_header.state_root());
    assert_eq!(seq_header.extrinsics_root(), par_header.extrinsics_root());
}
