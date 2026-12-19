//! The Dynamic Consensus Framework, node side.
//!
//! The Dynamic Consensus Framework is the agreement mechanism of the Cerulea
//! Blockchain. Eight engines carry the work. Three of them run on the node.
//! The Commit Engine reaches agreement and makes blocks irreversible. The
//! Authoring Engine selects the slot committee and the block author. The
//! Execution Engine groups transactions into domains and runs them in
//! parallel. The remaining five engines run inside the pallet set.
#![cfg_attr(not(feature = "std"), no_std)]
#![warn(missing_docs)]

/// The engines of the Dynamic Consensus Framework.
pub mod engines;

/// The wall clock every engine reads.
pub mod clock;

/// Core consensus engine implementation
pub mod dcf;

pub mod import_queue;
pub mod inherent_providers;
/// Block production and import
pub mod proposer_factory;

/// Core types and error handling
pub mod types;

/// The engine identifier the Cerulea block seal carries.
pub const CERULEA_ENGINE_ID: sp_runtime::ConsensusEngineId = *b"ceru";

/// The key type identifier of the Cerulea validator seal key.
///
/// The node keystore holds the ed25519 seal key under this identifier. The
/// Authoring Engine signs the block seal with that key. The Commit Engine
/// signs every vote with that key. Signing and keystore lookup both use this
/// identifier.
pub const CERULEA_KEY_TYPE: sp_core::crypto::KeyTypeId = sp_core::crypto::KeyTypeId(*b"cerk");

/// The key type identifier of the Cerulea validator draw key.
///
/// The node keystore holds the sr25519 draw key under this identifier. The
/// Authoring Engine evaluates the slot draw with that key. The draw key sits
/// apart from the seal key. A file keystore lists every key of one type
/// whatever its scheme, so a shared type would let a draw key pass for a seal
/// key.
pub const CERULEA_DRAW_KEY_TYPE: sp_core::crypto::KeyTypeId = sp_core::crypto::KeyTypeId(*b"cerd");

/// The engine identifier the Commit Engine carries on its messages.
pub const CERULEA_COMMIT_ENGINE_ID: sp_runtime::ConsensusEngineId = *b"cerf";

pub mod error;

/// Deployment policy checks
pub mod commit_config_validator;
/// Vote propagation across peers
pub mod commit_gossip;
/// Equivocation report propagation across peers
pub mod equivocation_gossip;
/// Commitment record builder
pub mod justification_builder;
/// Vote aggregation service
pub mod vote_aggregator;
/// Vote creation service
pub mod vote_creator;

pub mod finality;
/// Lifecycle tracing subsystem
pub mod lifecycle_tracer;
/// Monitoring and finality
pub mod metrics;

#[cfg(test)]
mod tests;

/// The test chain, runtime answers and propagation layer the service tests share.
#[cfg(test)]
pub(crate) mod test_support;

// Re-export commonly used types

/// Classify a native Blueprint action extrinsic into a [`PendingTransaction`]
/// using the Blueprint installed at `parent_hash`, propagating runtime API or
/// manifest decoding errors.
#[cfg(feature = "std")]
pub fn classify_extrinsic_manifest_checked<B, Api>(
    api: &Api,
    parent_hash: B::Hash,
    arrival: usize,
    tx: &B::Extrinsic,
) -> Result<Option<engines::manifest::PendingTransaction>, String>
where
    B: sp_runtime::traits::Block,
    Api: pallet_cerulea_dcf::DcfApi<
        B,
        cerulea_runtime::AccountId,
        u128,
        sp_runtime::traits::NumberFor<B>,
    >,
{
    use cerulea_runtime::blueprint_actions::{
        AccessManifest as BlueprintManifest, TransactionClass as BlueprintClass,
    };
    use cerulea_runtime::blueprint_collections::KeyRange as BlueprintRange;
    use codec::{Decode, Encode};
    use engines::manifest::{AccessManifest, CollectionAccess, PendingTransaction};
    use engines::{CollectionId, KeyRange, TransactionClass};

    let Some(manifest_res) = api
        .blueprint_manifest(parent_hash, tx.clone())
        .map_err(|reason| format!("Failed to query blueprint_manifest: {:?}", reason))?
    else {
        return Ok(None);
    };
    let (deployment, encoded) = manifest_res.map_err(|reason| {
        format!(
            "Blueprint manifest derivation failed: {}",
            String::from_utf8_lossy(&reason)
        )
    })?;
    let manifest = BlueprintManifest::decode(&mut encoded.as_slice())
        .map_err(|reason| format!("Failed to decode Blueprint AccessManifest: {:?}", reason))?;
    let class = match manifest.class {
        BlueprintClass::Routine => TransactionClass::Routine,
        BlueprintClass::Financial => TransactionClass::Financial,
        BlueprintClass::Structural => TransactionClass::Structural,
        BlueprintClass::Constitutional => TransactionClass::Constitutional,
    };
    let access = |entry: cerulea_runtime::blueprint_actions::AccessEntry| {
        let identity = (deployment, entry.collection.as_str()).encode();
        let collection = CollectionId(sp_core::hashing::blake2_128(&identity));
        let keys = match entry.range {
            BlueprintRange::Exact(key) => KeyRange::Exact(key),
            BlueprintRange::Prefix(key) => KeyRange::Prefix(key),
            BlueprintRange::Full => KeyRange::Full,
        };
        CollectionAccess::new(collection, keys)
    };
    let manifest = AccessManifest::build(
        class,
        manifest.reads.into_iter().map(access).collect(),
        manifest.writes.into_iter().map(access).collect(),
    )
    .map_err(|reason| format!("Invalid AccessManifest bounds: {:?}", reason))?;
    let body = tx.encode();
    let hash = sp_core::hashing::blake2_256(&body);
    Ok(Some(PendingTransaction::new(
        hash,
        arrival as u64,
        manifest,
        body,
    )))
}

/// Classify a native Blueprint action extrinsic into a [`PendingTransaction`]
/// using the Blueprint installed at `parent_hash`.
#[cfg(feature = "std")]
pub fn classify_extrinsic_manifest<B, Api>(
    api: &Api,
    parent_hash: B::Hash,
    arrival: usize,
    tx: &B::Extrinsic,
) -> Option<engines::manifest::PendingTransaction>
where
    B: sp_runtime::traits::Block,
    Api: pallet_cerulea_dcf::DcfApi<
        B,
        cerulea_runtime::AccountId,
        u128,
        sp_runtime::traits::NumberFor<B>,
    >,
{
    classify_extrinsic_manifest_checked(api, parent_hash, arrival, tx)
        .ok()
        .flatten()
}

/// Verify that every [`DomainExecutionResult`] passes bounds/commitment validation
/// and that no two conflict domains mutate the same raw storage key (`CHN-003`).
#[cfg(feature = "std")]
pub fn verify_disjoint_domain_changes(
    results: &[cerulea_primitives::domain_execution::DomainExecutionResult],
) -> Result<(), String> {
    let mut seen_keys = std::collections::BTreeSet::new();
    for res in results {
        res.validate().map_err(|err| {
            format!(
                "Domain {} result failed validation: {:?}",
                res.domain_index, err
            )
        })?;
        for change in &res.changes {
            if !seen_keys.insert(change.key.clone()) {
                return Err(format!(
                    "Cross-domain storage key conflict detected in domain {} (key len {})",
                    res.domain_index,
                    change.key.len()
                ));
            }
        }
    }
    Ok(())
}

/// Partition and canonically order runtime extrinsics using `DcfApi::blueprint_manifest`
/// and `DcfApi::signer_partition_key`, returning `(blueprint_manifest_count, pending, domains)`
/// (`CHN-001`, `CHN-002`, `CHN-003`).
#[cfg(feature = "std")]
pub fn partition_extrinsics_with_api<B, Api>(
    api: &Api,
    parent_hash: B::Hash,
    extrinsics: &[B::Extrinsic],
) -> Result<(usize, Vec<engines::manifest::PendingTransaction>, Vec<engines::ConflictDomain>), String>
where
    B: sp_runtime::traits::Block,
    Api: pallet_cerulea_dcf::DcfApi<
        B,
        cerulea_runtime::AccountId,
        u128,
        sp_runtime::traits::NumberFor<B>,
    >,
{
    use codec::Encode;
    use engines::execution::{order_domains, DomainPartitioner};
    use engines::manifest::{AccessManifest, CollectionAccess, PendingTransaction, WILDCARD_COLLECTION};
    use engines::{CollectionId, KeyRange, TransactionClass};

    let mut pending = Vec::with_capacity(extrinsics.len());
    let mut blueprint_manifest_count = 0usize;

    for (arrival, tx) in extrinsics.iter().enumerate() {
        let mut item = if let Some(item) =
            classify_extrinsic_manifest_checked(api, parent_hash, arrival, tx)?
        {
            blueprint_manifest_count += 1;
            item
        } else {
            // CHN-001: Non-Blueprint extrinsics receive an exclusive wildcard full-runtime
            // manifest so every transaction is accounted for in the conflict graph.
            let body = tx.encode();
            let hash = sp_core::hashing::blake2_256(&body);
            let full = CollectionAccess::new(WILDCARD_COLLECTION, KeyRange::Full);
            let manifest = AccessManifest::build(
                TransactionClass::Routine,
                vec![full.clone()],
                vec![full],
            )
            .map_err(|reason| format!("Invalid fallback AccessManifest: {:?}", reason))?;
            PendingTransaction::new(hash, arrival as u64, manifest, body)
        };

        if let Ok(Some(signer_col)) = api.signer_partition_key(parent_hash, tx.clone()) {
            let signer_access = CollectionAccess::exact(CollectionId(signer_col), &[]);
            if !item.manifest.writes.contains(&signer_access) {
                let mut writes = item.manifest.writes.to_vec();
                writes.push(signer_access);
                item.manifest = AccessManifest::build(
                    item.manifest.class,
                    item.manifest.reads.to_vec(),
                    writes,
                )
                .map_err(|reason| format!("Invalid signer AccessManifest: {:?}", reason))?;
            }
        }
        pending.push(item);
    }

    if pending.is_empty() {
        return Ok((0, pending, Vec::new()));
    }

    let mut domains = DomainPartitioner::new().partition_domains(&pending);
    order_domains(&pending, &mut domains);
    Ok((blueprint_manifest_count, pending, domains))
}

/// Partition, deterministically order, and execute all non-inherent extrinsics
/// per conflict domain using a bounded worker pool against `execute_domain_with_result`,
/// returning `(blueprint_manifest_count, ordered_tx_indices, StateRoots, Vec<DomainExecutionResult>)`
/// (`CHN-001`..`004`).
#[cfg(feature = "std")]
pub fn compute_runtime_domain_execution<B, C>(
    client: &C,
    parent_hash: B::Hash,
    header: B::Header,
    inherents: &[B::Extrinsic],
    extrinsics: &[B::Extrinsic],
    workers: Option<usize>,
    limits: cerulea_primitives::domain_execution::DomainResourceLimits,
) -> Result<
    (
        usize,
        Vec<usize>,
        engines::StateRoots,
        Vec<cerulea_primitives::domain_execution::DomainExecutionResult>,
    ),
    String,
>
where
    B: sp_runtime::traits::Block,
    C: sp_api::ProvideRuntimeApi<B> + Send + Sync,
    C::Api: pallet_cerulea_dcf::DcfApi<
        B,
        cerulea_runtime::AccountId,
        u128,
        sp_runtime::traits::NumberFor<B>,
    >,
{
    use cerulea_primitives::domain_execution::DomainExecutionResult;
    use engines::{StateRoot, StateRoots};
    use pallet_cerulea_dcf::DcfApi;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Mutex;

    let api = client.runtime_api();
    let (blueprint_manifest_count, _pending, domains) =
        partition_extrinsics_with_api(&*api, parent_hash, extrinsics)?;

    if domains.is_empty() {
        return Ok((
            0,
            Vec::new(),
            StateRoots::from_domain_roots(Vec::new()),
            Vec::new(),
        ));
    }

    // CHN-002: Canonical domain-ordered transaction index sequence.
    let ordered_indices: Vec<usize> = domains
        .iter()
        .flat_map(|domain| domain.members.iter().copied())
        .collect();

    let worker_count = workers
        .unwrap_or_else(|| {
            std::thread::available_parallelism()
                .map(|count| count.get())
                .unwrap_or(1)
        })
        .clamp(1, domains.len());

    let next = AtomicUsize::new(0);
    let results: Mutex<Vec<(usize, Result<DomainExecutionResult, String>)>> =
        Mutex::new(Vec::with_capacity(domains.len()));

    std::thread::scope(|scope| {
        for _ in 0..worker_count {
            scope.spawn(|| loop {
                let index = next.fetch_add(1, Ordering::SeqCst);
                if index >= domains.len() {
                    break;
                }
                let domain = &domains[index];
                let domain_txs: Vec<B::Extrinsic> = domain
                    .members
                    .iter()
                    .map(|&member| extrinsics[member].clone())
                    .collect();
                let worker_api = client.runtime_api();
                let res = match worker_api.execute_domain_with_result(
                    parent_hash,
                    index as u32,
                    header.clone(),
                    inherents.to_vec(),
                    domain_txs,
                    limits,
                ) {
                    Ok(Ok(domain_res)) => Ok(domain_res),
                    Ok(Err(reason)) => Err(format!(
                        "Domain {index} execution failed: {}",
                        String::from_utf8_lossy(&reason)
                    )),
                    Err(reason) => Err(format!(
                        "Domain {index} runtime API error: {:?}",
                        reason
                    )),
                };
                results
                    .lock()
                    .expect("domain results mutex")
                    .push((index, res));
            });
        }
    });

    let mut indexed = results.into_inner().expect("domain results mutex");
    indexed.sort_by_key(|(index, _)| *index);
    let mut domain_results = Vec::with_capacity(indexed.len());
    for (_, res) in indexed {
        domain_results.push(res?);
    }

    verify_disjoint_domain_changes(&domain_results)?;

    let domain_roots: Vec<StateRoot> = domain_results
        .iter()
        .map(|res| StateRoot(res.commitment))
        .collect();

    Ok((
        blueprint_manifest_count,
        ordered_indices,
        StateRoots::from_domain_roots(domain_roots),
        domain_results,
    ))
}

/// Partition, deterministically order, and execute all non-inherent extrinsics
/// per conflict domain using a bounded worker pool against an initialized block
/// context (`execute_domain_with_result`), returning
/// `(blueprint_manifest_count, ordered_tx_indices, StateRoots)` (`CHN-001`..`004`).
#[cfg(feature = "std")]
pub fn compute_runtime_domain_roots_ordered<B, C>(
    client: &C,
    parent_hash: B::Hash,
    header: B::Header,
    inherents: &[B::Extrinsic],
    extrinsics: &[B::Extrinsic],
    workers: Option<usize>,
) -> Result<(usize, Vec<usize>, engines::StateRoots), String>
where
    B: sp_runtime::traits::Block,
    C: sp_api::ProvideRuntimeApi<B> + Send + Sync,
    C::Api: pallet_cerulea_dcf::DcfApi<
        B,
        cerulea_runtime::AccountId,
        u128,
        sp_runtime::traits::NumberFor<B>,
    >,
{
    let (count, ordered_indices, roots, _) = compute_runtime_domain_execution(
        client,
        parent_hash,
        header,
        inherents,
        extrinsics,
        workers,
        cerulea_primitives::domain_execution::DomainResourceLimits::default(),
    )?;
    Ok((count, ordered_indices, roots))
}

/// Partition, deterministically order, and execute extrinsics per conflict domain
/// using a bounded worker pool (`execute_domain_extrinsics`), returning `(manifest_count, StateRoots)`.
#[cfg(feature = "std")]
pub fn compute_runtime_domain_roots<B, C>(
    client: &C,
    parent_hash: B::Hash,
    header: B::Header,
    inherents: &[B::Extrinsic],
    extrinsics: &[B::Extrinsic],
    workers: Option<usize>,
) -> Result<(usize, engines::StateRoots), String>
where
    B: sp_runtime::traits::Block,
    C: sp_api::ProvideRuntimeApi<B> + Send + Sync,
    C::Api: pallet_cerulea_dcf::DcfApi<
        B,
        cerulea_runtime::AccountId,
        u128,
        sp_runtime::traits::NumberFor<B>,
    >,
{
    let (manifest_count, _, roots) = compute_runtime_domain_roots_ordered(
        client,
        parent_hash,
        header,
        inherents,
        extrinsics,
        workers,
    )?;
    Ok((manifest_count, roots))
}
pub use dcf::{DcfConsensus, RealBlockImport};
pub use commit_config_validator::{CommitPolicyConfig, ConfigValidationError};
pub use error::{ConsensusError, ConsensusResult};
pub use finality::{CommitLedger, CommitRecord};
pub use finality::{FinalityNotification, FinalityNotifier};
pub use inherent_providers::CeruleaInherentDataProviders;
pub use proposer_factory::ProposerFactory;
pub use types::{
    AuthorSelectionMode, BlockT, ConsensusParams, EpochConfig, ValidatorInfo, ValidatorMetrics,
};
pub use vote_aggregator::{VoteAggregatorService, VotePoolPruningService};
pub use vote_creator::VoteCreatorService;

pub use engines::{
    AuthoringEngine, CollectionId, CommitEngine, Committee, CommitteeMember, ConflictDomain,
    Engine, EngineError, EngineKind, ExecutionEngine, KeyRange, Rank, Slot, SlotSeed,
    TransactionClass, TrustScore,
};

#[cfg(test)]
mod chn_determinism_tests {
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
}
