use super::*;
use cerulea_runtime::blueprint_actions::{
    AccessEntry, AccessManifest as BlueprintManifest, TransactionClass as BlueprintClass,
};
use cerulea_runtime::blueprint_collections::KeyRange as BlueprintRange;
use cerulea_runtime::opaque::Block;
use codec::Encode;
use sp_api::{ApiRef, ProvideRuntimeApi};
use sp_runtime::traits::{Block as BlockT, Header as HeaderT};
use sp_runtime::OpaqueExtrinsic;

struct MockDomainClient;
struct MockDomainApi;

impl ProvideRuntimeApi<Block> for MockDomainClient {
    type Api = MockDomainApi;
    fn runtime_api(&self) -> ApiRef<'_, Self::Api> {
        MockDomainApi.into()
    }
}

sp_api::mock_impl_runtime_apis! {
    impl pallet_cerulea_dcf::DcfApi<Block, cerulea_runtime::AccountId, u128, u32> for MockDomainApi {
        fn blueprint_manifest(extrinsic: <Block as BlockT>::Extrinsic) -> Option<Result<([u8; 32], Vec<u8>), Vec<u8>>> {
            let bytes = extrinsic.encode();
            let tag = *bytes.last().unwrap_or(&0);
            if tag == 0 {
                return None;
            }
            let col = match tag % 3 {
                1 => "orders",
                2 => "balances",
                _ => "audit",
            };
            let manifest = BlueprintManifest {
                action: cerulea_runtime::blueprint_types::ActionId::new("act"),
                reads: vec![],
                writes: vec![AccessEntry {
                    collection: cerulea_runtime::blueprint_types::CollectionId::new(col),
                    range: BlueprintRange::Exact(vec![tag]),
                }],
                class: BlueprintClass::Routine,
            };
            Some(Ok(([1u8; 32], manifest.encode())))
        }

        fn execute_domain_extrinsics(
            _header: <Block as BlockT>::Header,
            _inherents: Vec<<Block as BlockT>::Extrinsic>,
            extrinsics: Vec<<Block as BlockT>::Extrinsic>,
        ) -> Result<[u8; 32], Vec<u8>> {
            let mut preimage = b"cerulea.domain.mock.v1".to_vec();
            for ext in extrinsics {
                preimage.extend_from_slice(&ext.encode());
            }
            Ok(sp_core::hashing::blake2_256(&preimage))
        }

        fn execute_domain_with_outcomes(
            _header: <Block as BlockT>::Header,
            _inherents: Vec<<Block as BlockT>::Extrinsic>,
            extrinsics: Vec<<Block as BlockT>::Extrinsic>,
            _max_tx_weight: u64,
            max_tx_bytes: u32,
        ) -> Result<([u8; 32], Vec<Result<(), Vec<u8>>>), Vec<u8>> {
            let mut preimage = b"cerulea.domain.mock.v1".to_vec();
            let mut outcomes = Vec::with_capacity(extrinsics.len());
            for ext in extrinsics {
                let encoded = ext.encode();
                if encoded.len() > max_tx_bytes as usize {
                    outcomes.push(Err(b"Transaction exceeds encoded byte limit".to_vec()));
                } else {
                    preimage.extend_from_slice(&encoded);
                    outcomes.push(Ok(()));
                }
            }
            Ok((sp_core::hashing::blake2_256(&preimage), outcomes))
        }

        fn execute_domain_with_result(
            domain_index: u32,
            _header: <Block as BlockT>::Header,
            _inherents: Vec<<Block as BlockT>::Extrinsic>,
            extrinsics: Vec<<Block as BlockT>::Extrinsic>,
            limits: cerulea_primitives::domain_execution::DomainResourceLimits,
        ) -> Result<cerulea_primitives::domain_execution::DomainExecutionResult, Vec<u8>> {
            use cerulea_primitives::domain_execution::{
                DomainExecutionResult, DomainStorageChange, ResourceLimitKind,
                TxExecutionRecord, TxExecutionStatus, MAX_DOMAIN_TXS,
            };
            if extrinsics.len() > MAX_DOMAIN_TXS {
                return Err(b"Too many domain transactions".to_vec());
            }
            let mut preimage = b"cerulea.domain.mock.v1".to_vec();
            let mut tx_outcomes = Vec::with_capacity(extrinsics.len());
            let mut changes = Vec::new();
            for ext in extrinsics {
                let encoded = ext.encode();
                let tx_hash = sp_core::hashing::blake2_256(&encoded);
                let mem = (encoded.len() as u32).saturating_mul(2);
                if mem > limits.max_memory_bytes {
                    tx_outcomes.push(TxExecutionRecord {
                        tx_hash,
                        status: TxExecutionStatus::RejectedByLimit(ResourceLimitKind::Memory),
                        compute_weight: 0,
                        memory_bytes: mem,
                        storage_bytes: 0,
                    });
                    continue;
                }
                preimage.extend_from_slice(&encoded);
                changes.push(DomainStorageChange {
                    key: tx_hash.to_vec(),
                    value: Some(vec![1]),
                });
                tx_outcomes.push(TxExecutionRecord {
                    tx_hash,
                    status: TxExecutionStatus::Applied,
                    compute_weight: 1_000,
                    memory_bytes: mem,
                    storage_bytes: 33,
                });
            }
            let root = sp_core::hashing::blake2_256(&preimage);
            DomainExecutionResult::build(domain_index, tx_outcomes, changes, root)
                .map_err(|e| format!("{e:?}").into_bytes())
        }

        fn is_inherent_extrinsic(_extrinsic: <Block as BlockT>::Extrinsic) -> bool {
            false
        }

        fn signer_partition_key(_extrinsic: <Block as BlockT>::Extrinsic) -> Option<[u8; 16]> {
            None
        }

        fn finalize_block_with_domain_results(
            header: <Block as BlockT>::Header,
            _inherents: Vec<<Block as BlockT>::Extrinsic>,
            _extrinsics: Vec<<Block as BlockT>::Extrinsic>,
            _domain_results: Vec<cerulea_primitives::domain_execution::DomainExecutionResult>,
        ) -> Result<<Block as BlockT>::Header, Vec<u8>> {
            Ok(header)
        }
    }
}

#[test]
fn verify_disjoint_domain_changes_rejects_duplicate_keys_and_tampered_commitments() {
    use cerulea_primitives::domain_execution::{
        DomainExecutionResult, DomainStorageChange, TxExecutionRecord, TxExecutionStatus,
    };
    let rec = TxExecutionRecord {
        tx_hash: [1u8; 32],
        status: TxExecutionStatus::Applied,
        compute_weight: 100,
        memory_bytes: 64,
        storage_bytes: 16,
    };
    let r0 = DomainExecutionResult::build(
        0,
        vec![rec.clone()],
        vec![DomainStorageChange {
            key: b"shared-key".to_vec(),
            value: Some(b"v0".to_vec()),
        }],
        [2u8; 32],
    )
    .expect("r0 builds");
    let r1 = DomainExecutionResult::build(
        1,
        vec![rec],
        vec![DomainStorageChange {
            key: b"shared-key".to_vec(),
            value: Some(b"v1".to_vec()),
        }],
        [3u8; 32],
    )
    .expect("r1 builds");

    // Cross-domain key collision must fail closed
    assert!(verify_disjoint_domain_changes(&[r0.clone(), r1]).is_err());

    // Tampered commitment must fail validation
    let mut tampered = r0;
    tampered.state_root = [9u8; 32];
    assert!(verify_disjoint_domain_changes(&[tampered]).is_err());
}

#[test]
fn wildcard_fallback_conflicts_with_every_blueprint_collection() {
    use engines::manifest::{CollectionAccess, WILDCARD_COLLECTION};
    let wildcard = CollectionAccess::full(WILDCARD_COLLECTION);
    let blueprint_col = CollectionAccess::exact(CollectionId([0x12; 16]), b"k1");
    assert!(wildcard.overlaps(&blueprint_col));
    assert!(blueprint_col.overlaps(&wildcard));
}

#[test]
fn one_vs_eight_workers_produce_identical_order_and_domain_roots() {
    let client = MockDomainClient;
    let parent_hash = Default::default();
    let header = <Block as BlockT>::Header::new(
        1,
        Default::default(),
        Default::default(),
        parent_hash,
        Default::default(),
    );
    let txs: Vec<OpaqueExtrinsic> = (0u8..=8)
        .map(|i| OpaqueExtrinsic::from_bytes(&vec![1u8, 2, 3, i].encode()).expect("opaque"))
        .collect();

    let (count_1, order_1, roots_1) = compute_runtime_domain_roots_ordered(
        &client,
        parent_hash,
        header.clone(),
        &[],
        &txs,
        Some(1),
    )
    .expect("1-worker execution");

    let (count_8, order_8, roots_8) = compute_runtime_domain_roots_ordered(
        &client,
        parent_hash,
        header,
        &[],
        &txs,
        Some(8),
    )
    .expect("8-worker execution");

    assert_eq!(count_1, 8);
    assert_eq!(count_1, count_8);
    assert_eq!(order_1, order_8);
    assert_eq!(order_1.len(), txs.len());
    assert_eq!(roots_1, roots_8);
    assert!(roots_1.consistent());
}
