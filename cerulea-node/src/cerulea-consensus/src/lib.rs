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

/// Partition, deterministically order, and execute native Blueprint extrinsics
/// per conflict domain using a bounded worker pool against an initialized block
/// context (`execute_domain_extrinsics`), returning `(manifest_count, StateRoots)`.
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
    use engines::execution::{order_domains, DomainPartitioner};
    use engines::{StateRoot, StateRoots};
    use pallet_cerulea_dcf::DcfApi;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Mutex;

    let api = client.runtime_api();
    let mut pending = Vec::new();
    let mut original_indices = Vec::new();
    for (arrival, tx) in extrinsics.iter().enumerate() {
        if let Some(item) = classify_extrinsic_manifest_checked(&*api, parent_hash, arrival, tx)? {
            pending.push(item);
            original_indices.push(arrival);
        }
    }
    let manifest_count = pending.len();
    if pending.is_empty() {
        return Ok((0, StateRoots::from_domain_roots(Vec::new())));
    }

    let mut domains = DomainPartitioner::new().partition_domains(&pending);
    order_domains(&pending, &mut domains);

    let worker_count = workers
        .unwrap_or_else(|| {
            std::thread::available_parallelism()
                .map(|count| count.get())
                .unwrap_or(1)
        })
        .clamp(1, domains.len());

    let next = AtomicUsize::new(0);
    let results: Mutex<Vec<(usize, Result<StateRoot, String>)>> =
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
                    .map(|&member| extrinsics[original_indices[member]].clone())
                    .collect();
                let worker_api = client.runtime_api();
                let res = match worker_api.execute_domain_extrinsics(
                    parent_hash,
                    header.clone(),
                    inherents.to_vec(),
                    domain_txs,
                ) {
                    Ok(Ok(root)) => Ok(StateRoot(root)),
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
    let mut domain_roots = Vec::with_capacity(indexed.len());
    for (_, res) in indexed {
        domain_roots.push(res?);
    }
    Ok((manifest_count, StateRoots::from_domain_roots(domain_roots)))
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
