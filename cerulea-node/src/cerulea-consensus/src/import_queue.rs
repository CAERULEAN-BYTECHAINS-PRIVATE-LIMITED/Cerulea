//! Block import for the Dynamic Consensus Framework.
//!
//! Import accepts a block only where the header carries a Cerulea seal and that
//! seal passes every check. The unsigned authorship path is gone. Earlier
//! releases read the author from an unsigned digest item naming a public key,
//! so any node built a block naming the scheduled author and the verifier
//! accepted it. Import now reads the seal alone.
//!
//! # What import checks
//!
//! 1. **The header carries a Cerulea seal.** A header without one never
//!    imports.
//! 2. **Membership.** The chain publishes the committee drawn for the slot.
//!    The named author holds a seat in that committee.
//! 3. **Signature.** The seal verifies against the author public key, and the
//!    chain records that key against the draw key that won the seat.
//! 4. **Timing.** The rank the author claimed holds the slot at the moment the
//!    seal carries.
//! 5. **Membership of the active set.** The framework pallet lists the active
//!    validators, and the seal author sits in that list.
//!
//! Checks two, three and four run inside `engines::authoring::verify`. Import
//! builds the slot context from the chain and hands the work to the engine.
//!
//! # Equivocation detection
//!
//! Import keeps the sealed head of every block it accepts. A second head for
//! one slot, one rank and one author seal key completes an equivocation proof.
//! The queue holds the proof and raises an alert in the log. The node then
//! submits the evidence extrinsic to the framework pallet, which returns the
//! standing of that validator to zero and records the fault. A peer that saw
//! only one of the two headers learns of the other through a report, and
//! [`DcfImportQueue::accept_equivocation_report`] checks that report before the
//! queue takes it.

use crate::engines::authoring::committee::SlotCommittee;
use crate::engines::authoring::draw::{derive_slot_seed, DrawInput};
use crate::engines::authoring::equivocation::{
    accept_report, EquivocationProof, EquivocationTracker, ReportQueue,
};
use crate::engines::authoring::fallback::{AuthoringPolicy, SlotSchedule};
use crate::engines::authoring::seal::{
    extract_seal, is_cerulea_seal, strip_seal, BlockSeal, ValidatorKeys,
};
use crate::engines::authoring::verify::{verify_seal_on_arrival, KeyRegistry};
use crate::engines::{CommitteeMember, Rank, Slot, TrustScore};
use crate::metrics::ConsensusMetrics;
use crate::types::ValidatorMetrics;
use cerulea_runtime::AccountId;
use log::{debug, error, info, warn};
use pallet_cerulea_dcf::DcfApi as RuntimeDcfApi;
use pallet_cerulea_registry::CeruleaAuthoringApi;
use parking_lot::RwLock;
use sc_client_api::Backend;
use sc_consensus::{BlockCheckParams, BlockImport, BlockImportParams, ImportResult, Verifier};
use sp_api::ProvideRuntimeApi;
use sp_blockchain::HeaderBackend;
use sp_consensus::Error;
use sp_core::{ed25519, sr25519};
use sp_runtime::traits::{Block as BlockTrait, Header as HeaderT, NumberFor, SaturatedConversion};
use std::collections::BTreeMap;
use std::sync::Arc;

/// Build the committee of one slot from the seats the chain published.
///
/// Each seat names a validator, the draw key that won the seat and the rank the
/// validator holds. Every node reads the same seats from the same chain state.
pub fn committee_from_seats(
    slot: Slot,
    seats: &[pallet_cerulea_registry::keys::SlotCommitteeSeat<AccountId>],
) -> SlotCommittee {
    SlotCommittee {
        slot,
        members: seats
            .iter()
            .map(|seat| CommitteeMember {
                validator: sr25519::Public::from_raw(seat.keys.draw),
                rank: Rank(seat.rank),
                weighted_draw: seat.seat_value,
            })
            .collect(),
    }
}

/// Build the key registry from the key sets the chain published.
///
/// The registry records the commit weight beside each key pair. That weight is
/// the Trust Score the Standing Engine composes, which the chain answers in
/// parts per million. A validator the chain names no weight for records a
/// score of zero, so the tally never invents weight the chain did not give.
pub fn registry_from_keys(
    keys: &[(AccountId, pallet_cerulea_registry::keys::ValidatorKeySet)],
    commit_weights: &[(AccountId, u32)],
) -> KeyRegistry {
    let held: BTreeMap<&AccountId, u32> = commit_weights
        .iter()
        .map(|(validator, parts)| (validator, *parts))
        .collect();
    KeyRegistry::from_weighted_pairs(keys.iter().map(|(validator, set)| {
        let keys = ValidatorKeys::new(
            sr25519::Public::from_raw(set.draw),
            ed25519::Public::from_raw(set.seal),
        );
        let parts = held.get(validator).copied().unwrap_or(0);
        (keys, TrustScore::from_parts_per_million(parts))
    }))
}

/// The wait before import checks a block that claims a moment ahead of the
/// local clock.
///
/// A block inside the arrival allowance needs no wait. A block ahead by more,
/// up to the rank timeout, waits until its claimed moment arrives. Two
/// honest clocks and a short network path explain that much, and the peer
/// that relayed the block keeps its connection. A block further ahead comes
/// from a clock that runs fast, gets no wait, and the arrival check refuses
/// it.
pub fn early_wait_ms(claimed_ms: u64, now_ms: u64, rank_timeout_ms: u64) -> Option<u64> {
    use crate::engines::authoring::verify::ARRIVAL_ALLOWANCE_MS;
    let ahead = claimed_ms.checked_sub(now_ms)?;
    if ahead <= ARRIVAL_ALLOWANCE_MS || ahead > rank_timeout_ms {
        return None;
    }
    Some(ahead)
}

/// The state a block is checked against: the state of its parent.
///
/// The slot committee, the key records and the active set that decide whether
/// a block was authored correctly are the ones its parent left behind. Two
/// forks can carry different epoch draws and different key records. A block
/// checked against the best state of another fork fails although its author
/// held the slot, and sync then drops the peer that sent it. Checking against
/// the parent gives every node the same answer for one block, whichever fork
/// it follows.
///
/// `parent_known` answers whether the node holds a block, so the call reads
/// the parent state only once that state exists.
pub fn verification_state<H: HeaderT>(
    header: &H,
    parent_known: impl Fn(H::Hash) -> Result<bool, String>,
) -> Result<H::Hash, String> {
    let parent = *header.parent_hash();
    match parent_known(parent) {
        Ok(true) => Ok(parent),
        Ok(false) => Err(format!(
            "Block {} arrived before its parent {:?}. Fix: import the parent first, which sync does on its next request.",
            header.number(),
            parent
        )),
        Err(reason) => Err(format!(
            "The parent of block {} failed to load: {}. Fix: check the node database.",
            header.number(),
            reason
        )),
    }
}

/// What import learned about the author of one block.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SealedAuthorship {
    /// The account of the author.
    pub author: AccountId,
    /// The slot the block serves.
    pub slot: Slot,
    /// The rank the author claimed.
    pub rank: u8,
}

/// Read the account of a seal author.
pub fn author_account(seal: &BlockSeal) -> AccountId {
    AccountId::from(seal.claim.author.0)
}

/// The import queue of the Dynamic Consensus Framework.
pub struct DcfImportQueue<B, C, BE>
where
    B: BlockTrait,
    C: ProvideRuntimeApi<B> + HeaderBackend<B> + Send + Sync + 'static,
    C::Api: RuntimeDcfApi<B, AccountId, u128, NumberFor<B>> + CeruleaAuthoringApi<B, AccountId>,
    BE: Backend<B>,
{
    client: Arc<C>,
    metrics: ValidatorMetrics,
    consensus_metrics: Option<ConsensusMetrics>,
    equivocation: Arc<RwLock<EquivocationTracker>>,
    reports: Arc<RwLock<ReportQueue>>,
    checkpoint_store: Option<Arc<RwLock<crate::engines::checkpoint::CheckpointStore>>>,
    _phantom: std::marker::PhantomData<(B, BE)>,
}

impl<B, C, BE> DcfImportQueue<B, C, BE>
where
    B: BlockTrait,
    C: ProvideRuntimeApi<B> + HeaderBackend<B> + Send + Sync + 'static,
    C::Api: RuntimeDcfApi<B, AccountId, u128, NumberFor<B>> + CeruleaAuthoringApi<B, AccountId>,
    BE: Backend<B>,
{
    /// Build an import queue over a client.
    pub fn new(client: Arc<C>) -> Self {
        Self {
            client,
            metrics: ValidatorMetrics::default(),
            consensus_metrics: None,
            equivocation: Arc::new(RwLock::new(EquivocationTracker::new())),
            reports: Arc::new(RwLock::new(ReportQueue::new())),
            checkpoint_store: None,
            _phantom: std::marker::PhantomData,
        }
    }

    /// Build an import queue that reports to the metrics registry.
    pub fn new_with_metrics(client: Arc<C>, consensus_metrics: ConsensusMetrics) -> Self {
        Self {
            client,
            metrics: ValidatorMetrics::default(),
            consensus_metrics: Some(consensus_metrics),
            equivocation: Arc::new(RwLock::new(EquivocationTracker::new())),
            reports: Arc::new(RwLock::new(ReportQueue::new())),
            checkpoint_store: None,
            _phantom: std::marker::PhantomData,
        }
    }

    /// Attach a `CheckpointStore` so block import rejects blocks that disagree
    /// with anchored checkpoints.
    pub fn with_checkpoint_store(
        mut self,
        store: Arc<RwLock<crate::engines::checkpoint::CheckpointStore>>,
    ) -> Self {
        self.checkpoint_store = Some(store);
        self
    }

    /// The import counters this queue holds.
    pub fn get_metrics(&self) -> &ValidatorMetrics {
        &self.metrics
    }

    /// Return the counters to zero.
    pub fn reset_metrics(&mut self) {
        self.metrics = ValidatorMetrics::default();
        info!("Commit Engine import: counters reset");
    }

    /// Check the seal of one block header.
    ///
    /// The call reports one sentence naming the fix wherever a check fails.
    pub fn verify_authorship(&self, header: &B::Header) -> Result<SealedAuthorship, String> {
        let block_number = (*header.number()).saturated_into::<u32>();

        // Check one. The header carries a Cerulea seal.
        let seal = extract_seal(header).ok_or_else(|| {
            format!(
                "Block {} carries no Cerulea seal. Fix: produce the block on a node holding the \
                 author key for that slot.",
                block_number
            )
        })?;

        let api = self.client.runtime_api();
        // Every check reads the state the parent of this block left behind.
        let state = verification_state(header, |hash| {
            self.client
                .header(hash)
                .map(|held| held.is_some())
                .map_err(|reason| format!("{:?}", reason))
        })?;
        let parent_hash = *header.parent_hash();
        let mut parent_bytes = [0u8; 32];
        let reference = parent_hash.as_ref();
        if reference.len() != parent_bytes.len() {
            return Err(format!(
                "Block {} carries a parent hash of {} bytes. Fix: run a node whose block hash is \
                 thirty two bytes wide.",
                block_number,
                reference.len()
            ));
        }
        parent_bytes.copy_from_slice(reference);

        // The chain publishes the committee for the slot and the key set of
        // every active validator. Import reads both and hands them to the
        // Authoring Engine.
        let seats = api
            .slot_committee(state, seal.claim.slot.0, parent_bytes)
            .map_err(|reason| {
                format!(
                    "The slot committee failed to load: {:?}. Fix: check that the node runtime \
                     matches the chain specification.",
                    reason
                )
            })?;
        if seats.is_empty() {
            return Err(format!(
                "Block {} arrived while slot {} holds no drawn committee. Fix: have each active \
                 validator publish its draw for the epoch that runs now.",
                block_number, seal.claim.slot.0
            ));
        }
        let key_sets = api.active_validator_keys(state).map_err(|reason| {
            format!(
                "The validator key records failed to load: {:?}. Fix: check that the node runtime \
                 matches the chain specification.",
                reason
            )
        })?;
        // The commit weight of a validator is its Trust Score. Import records
        // that weight beside the key pair.
        let commit_weights = api.validator_commit_weights(state).map_err(|reason| {
            format!(
                "The validator commit weights failed to load: {:?}. Fix: check that the node \
                 runtime matches the chain specification.",
                reason
            )
        })?;

        let seed = derive_slot_seed(reference, seal.claim.slot);
        let input = DrawInput::new(seal.claim.slot, seed);
        let committee = committee_from_seats(seal.claim.slot, &seats);
        let registry = registry_from_keys(&key_sets, &commit_weights);
        let mut policy = AuthoringPolicy::standard();
        if let Ok(timeout_ms) = api.get_authoring_rank_timeout_ms(state) {
            if timeout_ms > 0 {
                policy.rank_timeout_ms = timeout_ms;
            }
        }
        let schedule = SlotSchedule::for_slot(seal.claim.slot, policy);
        let context =
            crate::engines::authoring::verify::SlotContext::new(input, committee, schedule);

        // Checks two, three and four. Membership, signature and rank timing.
        // The rank window reads the moment the seal claims, and the local
        // clock bounds that claim, so a later rank never takes the slot while
        // an earlier rank still holds it.
        let arrival_ms = crate::clock::now_ms();
        let verified = match verify_seal_on_arrival(header, &seal, &context, &registry, arrival_ms)
        {
            Ok(verified) => verified,
            Err(reason) => {
                // A header claiming a rank its author lacks never imports.
                // The author still signed it, so the sealed head joins the
                // equivocation memory and a second header for the slot
                // completes the evidence.
                if matches!(reason, crate::engines::EngineError::RankMismatch { .. }) {
                    self.observe_refused_for_equivocation(header, &seal, &registry);
                }
                return Err(reason.to_string());
            }
        };

        let author = author_account(&seal);

        // Check five. The author holds a seat in the active validator set.
        let active = api.get_active_validators(state).map_err(|reason| {
            format!(
                "The active validator set failed to load: {:?}. Fix: check that the node runtime \
                 matches the chain specification.",
                reason
            )
        })?;
        if active.is_empty() {
            return Err(format!(
                "Block {} arrived while the active validator set holds no members. Fix: admit at \
                 least one validator through the Admission Engine.",
                block_number
            ));
        }
        let seated = seats
            .iter()
            .find(|seat| seat.keys.draw == verified.keys.draw.0)
            .map(|seat| seat.validator.clone())
            .ok_or_else(|| {
                format!(
                    "Block {} names a draw key with no seat record. Fix: register the validator \
                     keys through the Admission Engine before authoring.",
                    block_number
                )
            })?;
        if !active.contains(&seated) {
            if let Some(metrics) = &self.consensus_metrics {
                metrics.record_author_mismatch();
            }
            return Err(format!(
                "Block {} names an author outside the active validator set. Fix: admit the \
                 validator through the Admission Engine before it authors.",
                block_number
            ));
        }

        // The sealed head joins the equivocation memory. A second head for this
        // slot, this rank and this seal key completes the evidence.
        self.observe_for_equivocation(header, &seal);

        Ok(SealedAuthorship {
            author,
            slot: verified.slot,
            rank: verified.rank.0,
        })
    }

/// Block height at which Cerulea execution domain root commitments become mandatory (`CHN-003`).
pub const EXECUTION_COMMITMENT_ACTIVATION_BLOCK: u32 = 1;

    /// Verify any `StateRoots` digest item (`CERULEA_ENGINE_ID`) carried in the
    /// block header against the block's native Blueprint transactions (`CHN-001`..`004`).
    pub fn verify_domain_roots(
        &self,
        header: &B::Header,
        body: Option<&[B::Extrinsic]>,
    ) -> Result<(), String> {
        use codec::DecodeAll;
        let mut raw_commitments = header.digest().logs().iter().filter_map(|item| match item {
            sp_runtime::generic::DigestItem::Consensus(engine, payload)
                if *engine == crate::CERULEA_ENGINE_ID =>
            {
                Some(payload)
            }
            _ => None,
        });

        let first = raw_commitments.next();
        if raw_commitments.next().is_some() {
            return Err(format!(
                "Block {:?} carries duplicate Cerulea domain root commitments. \
                 Fix: include at most one execution commitment in the block header.",
                header.number()
            ));
        }

        let committed = match first {
            Some(payload) => Some(
                crate::engines::StateRoots::decode_all(&mut &payload[..]).map_err(|reason| {
                    format!(
                        "Block {:?} carries a malformed or trailing-byte Cerulea domain root commitment: {:?}. \
                         Fix: encode StateRoots canonically without trailing bytes.",
                        header.number(),
                        reason
                    )
                })?,
            ),
            None => None,
        };

        if let Some(ref roots) = committed {
            if !roots.consistent() {
                return Err(format!(
                    "Block {:?} carries an inconsistent combined domain root. \
                     Fix: recompute the combined root from the per-domain roots.",
                    header.number()
                ));
            }
        }

        let block_number = (*header.number()).saturated_into::<u32>();
        if let Some(extrinsics) = body {
            let parent_hash = *header.parent_hash();
            let api = self.client.runtime_api();
            let mut inherent_end = 0usize;
            for (idx, tx) in extrinsics.iter().enumerate() {
                let is_inherent = api
                    .is_inherent_extrinsic(parent_hash, tx.clone())
                    .map_err(|reason| {
                        format!(
                            "Failed to check inherent extrinsic {} at block {:?}: {:?}",
                            idx,
                            header.number(),
                            reason
                        )
                    })?;
                if !is_inherent {
                    break;
                }
                inherent_end = idx + 1;
            }
            let pre_execution_digest = sp_runtime::generic::Digest {
                logs: strip_seal(header)
                    .digest()
                    .logs()
                    .iter()
                    .filter(|item| {
                        !matches!(
                            item,
                            sp_runtime::generic::DigestItem::Consensus(id, _)
                                if *id == crate::CERULEA_ENGINE_ID
                        )
                    })
                    .cloned()
                    .collect(),
            };
            let context_header = B::Header::new(
                *header.number(),
                Default::default(),
                Default::default(),
                parent_hash,
                pre_execution_digest,
            );
            let txs = &extrinsics[inherent_end..];
            let (manifest_count, ordered_indices, expected, domain_results) =
                crate::compute_runtime_domain_execution(
                    &*self.client,
                    parent_hash,
                    context_header,
                    &extrinsics[..inherent_end],
                    txs,
                    None,
                    cerulea_primitives::domain_execution::DomainResourceLimits::default(),
                )?;
            // CHN-002: Import must reject any block whose non-inherent extrinsic order
            // diverges from canonical domain ordering.
            if !ordered_indices.iter().copied().eq(0..txs.len()) {
                return Err(format!(
                    "Block {:?} transaction order diverges from canonical domain ordering ({:?}). \
                     Fix: author blocks using compute_runtime_domain_roots_ordered.",
                    header.number(),
                    ordered_indices
                ));
            }
            // CHN-004 / AMF-004 / AMF-005: Import must reject any block containing a
            // limit-rejected or manifest/dispatch-failed transaction.
            if domain_results.iter().any(|r| {
                r.tx_outcomes.iter().any(|o| {
                    matches!(
                        o.status,
                        cerulea_primitives::domain_execution::TxExecutionStatus::RejectedByLimit(_)
                            | cerulea_primitives::domain_execution::TxExecutionStatus::Failed(_)
                    )
                })
            }) {
                return Err(format!(
                    "Block {:?} contains a transaction that exceeded CHN-004 resource limits or failed execution/manifest checks.",
                    header.number()
                ));
            }
            match committed {
                None if manifest_count > 0
                    && block_number >= Self::EXECUTION_COMMITMENT_ACTIVATION_BLOCK =>
                {
                    return Err(format!(
                        "Block {:?} contains {} Blueprint action(s) without an execution domain root commitment. \
                         Fix: author blocks with StateRoots attached to the header.",
                        header.number(),
                        manifest_count
                    ));
                }
                Some(roots) if roots != expected => {
                    return Err(format!(
                        "Block {:?} committed domain roots ({:?}) do not match execution result ({:?}). \
                         Fix: ensure authoring and import use the same Execution Engine domain partitioning and ordering.",
                        header.number(),
                        roots.combined,
                        expected.combined
                    ));
                }
                _ => {}
            }
        }
        Ok(())
    }

    /// Verify any `AggregateSignature` digest item (`CERULEA_COMMIT_ENGINE_ID`)
    /// carried in the block header, refusing any bitmap that claims a non-member (CHN-013, CHN-014).
    pub fn verify_aggregate_commit_digest(
        &self,
        header: &B::Header,
        body: Option<&[B::Extrinsic]>,
    ) -> Result<(), String> {
        let Some(agg) = crate::engines::commit::AggregateSignature::from_digest(header.digest())
        else {
            return Ok(());
        };
        let state = *header.parent_hash();
        let key_sets = self
            .client
            .runtime_api()
            .active_validator_keys(state)
            .map_err(|reason| {
                format!(
                    "Failed to load validator keys for aggregate check: {:?}",
                    reason
                )
            })?;
        if !agg.signers.well_formed() || agg.signers.len() != key_sets.len() {
            return Err(format!(
                "Block {:?} carries an aggregate signer bitmap claiming non-members (bitmap_len={}, active_validators={})",
                header.number(),
                agg.signers.len(),
                key_sets.len()
            ));
        }
        match agg.scheme {
            crate::engines::commit::SCHEME_BLS_V2 => {
                let bls_pairs = self
                    .client
                    .runtime_api()
                    .active_validator_bls_keys(state)
                    .map_err(|reason| {
                        format!(
                            "Failed to load validator BLS keys for aggregate check: {:?}",
                            reason
                        )
                    })?;
                let bls_map: std::collections::BTreeMap<_, [u8; 48]> =
                    bls_pairs.into_iter().collect();
                let mut bls_keys = Vec::with_capacity(key_sets.len());
                for (acc, _) in &key_sets {
                    let bls = bls_map.get(acc).copied().ok_or_else(|| {
                        format!(
                            "Block {:?} BLS aggregate check failed: validator {:?} has no registered BLS key.",
                            header.number(),
                            acc
                        )
                    })?;
                    bls_keys.push(bls);
                }
                agg.verify_bls(&bls_keys).map_err(|reason| {
                    format!("BLS aggregate signature verification failed: {:?}", reason)
                })?;
            }
            _ => {
                let seal_keys: Vec<sp_core::ed25519::Public> = key_sets
                    .iter()
                    .map(|(_, keys)| sp_core::ed25519::Public::from_raw(keys.seal))
                    .collect();
                agg.verify(&seal_keys).map_err(|reason| {
                    format!("Aggregate signature verification failed: {:?}", reason)
                })?;
            }
        }

        // CHN-013 / CHN-014: Fail closed if scores, thresholds, or body are unavailable,
        // and verify each conflict domain's highest TransactionClass threshold.
        let scores = self
            .client
            .runtime_api()
            .get_validator_scores(state)
            .map_err(|reason| {
                format!(
                    "Failed to load validator scores for aggregate threshold check: {:?}",
                    reason
                )
            })?;
        let (routine_pct, financial_pct, structural_pct, constitutional_pct) = self
            .client
            .runtime_api()
            .get_assurance_thresholds(state)
            .map_err(|reason| {
                format!(
                    "Failed to load assurance thresholds for aggregate check: {:?}",
                    reason
                )
            })?;
        let score_map: std::collections::BTreeMap<_, u128> = scores
            .into_iter()
            .map(|(acc, score)| (acc, score as u128))
            .collect();
        let mut weights = Vec::with_capacity(key_sets.len());
        for (acc, _) in &key_sets {
            let score = score_map.get(acc).copied().ok_or_else(|| {
                format!(
                    "Block {:?} aggregate check failed: validator {:?} missing Trust Score in parent state.",
                    header.number(),
                    acc
                )
            })?;
            if score == 0 {
                return Err(format!(
                    "Block {:?} aggregate check failed: validator {:?} has zero Trust Score.",
                    header.number(),
                    acc
                ));
            }
            weights.push(score);
        }
        let trust_weights: Vec<crate::engines::TrustScore> = weights
            .iter()
            .map(|&w| crate::engines::TrustScore(w.min(u32::MAX as u128) as u32))
            .collect();
        let total_weight: u128 = trust_weights.iter().map(|t| t.weight()).sum();
        if total_weight == 0 {
            return Err(format!(
                "Block {:?} has zero total validator weight for aggregate check.",
                header.number()
            ));
        }
        let signed_weight = agg.signed_weight(&trust_weights);

        let extrinsics = body.ok_or_else(|| {
            format!(
                "Block {:?} carries an aggregate signature without a body for domain-class verification.",
                header.number()
            )
        })?;
        let api = self.client.runtime_api();
        let mut inherent_end = 0usize;
        for (idx, tx) in extrinsics.iter().enumerate() {
            let is_inherent = api.is_inherent_extrinsic(state, tx.clone()).map_err(|reason| {
                format!(
                    "Failed to check inherent extrinsic {} at block {:?}: {:?}",
                    idx,
                    header.number(),
                    reason
                )
            })?;
            if !is_inherent {
                break;
            }
            inherent_end = idx + 1;
        }
        let (_manifest_count, pending, domains) =
            crate::partition_extrinsics_with_api(&*api, state, &extrinsics[inherent_end..])?;

        // Verify 1-to-1 correspondence between partitioned conflict domains and committed StateRoots.
        if let Some(committed_roots) = crate::engines::StateRoots::from_digest(header.digest()) {
            if !domains.is_empty() && committed_roots.len() != domains.len() {
                return Err(format!(
                    "Block {:?} domain count ({}) does not match committed StateRoots count ({}).",
                    header.number(),
                    domains.len(),
                    committed_roots.len()
                ));
            }
        }

        let mut domain_thresholds: Vec<u128> = if domains.is_empty() {
            vec![routine_pct.max(51) as u128]
        } else {
            Vec::with_capacity(domains.len())
        };
        for domain in &domains {
            let mut domain_pct = routine_pct.max(51) as u128;
            for &member in &domain.members {
                let class_pct = match pending[member].manifest.class {
                    crate::engines::TransactionClass::Routine => routine_pct,
                    crate::engines::TransactionClass::Financial => financial_pct,
                    crate::engines::TransactionClass::Structural => structural_pct,
                    crate::engines::TransactionClass::Constitutional => constitutional_pct,
                };
                domain_pct = domain_pct.max(class_pct as u128);
            }
            domain_thresholds.push(domain_pct);
        }
        for (domain_idx, required_pct) in domain_thresholds.into_iter().enumerate() {
            if signed_weight.saturating_mul(100) < total_weight.saturating_mul(required_pct) {
                return Err(format!(
                    "Block {:?} domain {domain_idx} aggregate weight ({signed_weight}) is below required {required_pct}% of {total_weight}.",
                    header.number()
                ));
            }
        }
        Ok(())
    }

    /// Keep the sealed head of one block and raise any equivocation it shows.
    ///
    /// The call runs on every block that passes the seal checks. A header
    /// whose claim runs to an unexpected length leaves the memory untouched.
    pub fn observe_for_equivocation(&self, header: &B::Header, seal: &BlockSeal) {
        let detected = {
            let mut tracker = self.equivocation.write();
            match tracker.observe_header(header, seal) {
                Ok(found) => found,
                Err(reason) => {
                    debug!(
                        "Authoring Engine equivocation: the sealed head was set aside. {}",
                        reason
                    );
                    None
                }
            }
        };
        if let Some(proof) = detected {
            self.raise_equivocation(proof);
        }
    }

    /// Keep the sealed head of one header refused on its claimed rank.
    ///
    /// The tracker checks the recorded seal key and the seal signature first,
    /// so only a header the author signed joins the memory.
    pub fn observe_refused_for_equivocation(
        &self,
        header: &B::Header,
        seal: &BlockSeal,
        registry: &KeyRegistry,
    ) {
        let detected = {
            let mut tracker = self.equivocation.write();
            match tracker.observe_refused(header, seal, registry) {
                Ok(found) => found,
                Err(reason) => {
                    debug!(
                        "Authoring Engine equivocation: the refused head was set aside. {}",
                        reason
                    );
                    None
                }
            }
        };
        if let Some(proof) = detected {
            self.raise_equivocation(proof);
        }
    }

    /// Place one proof in the queue and raise the alert.
    fn raise_equivocation(&self, proof: EquivocationProof) {
        let placed = self.reports.write().place(proof);
        if placed {
            warn!(
                "Authoring Engine equivocation: validator {:?} sealed two headers for slot {} at                  rank {}. The evidence goes to the framework pallet and standing returns to zero.",
                proof.first.seal_key(),
                proof.first.slot(),
                proof.first.rank()
            );
            if let Some(metrics) = &self.consensus_metrics {
                metrics.record_author_mismatch();
            }
        }
    }

    /// Accept one equivocation report arriving from a peer.
    ///
    /// The byte bound runs before any decoding. The evidence check then runs
    /// over the whole proof, so the node trusts no peer. The call reports the
    /// facts the proof states.
    pub fn accept_equivocation_report(
        &self,
        bytes: &[u8],
    ) -> Result<crate::engines::authoring::equivocation::EquivocationFacts, String> {
        let (report, facts) = accept_report(bytes).map_err(|reason| reason.to_string())?;
        self.raise_equivocation(report.proof);
        Ok(facts)
    }

    /// The proofs waiting for the evidence extrinsic.
    pub fn equivocation_reports(&self) -> Vec<EquivocationProof> {
        self.reports.read().held()
    }

    /// Take every waiting proof out for submission.
    pub fn take_equivocation_reports(&self) -> Vec<EquivocationProof> {
        self.reports.write().drain()
    }

    /// The number of equivocations this node has detected.
    pub fn equivocation_count(&self) -> u64 {
        self.equivocation.read().detections()
    }
}

#[async_trait::async_trait]
impl<B, C, BE> BlockImport<B> for DcfImportQueue<B, C, BE>
where
    B: BlockTrait,
    C: ProvideRuntimeApi<B> + HeaderBackend<B> + Send + Sync + 'static,
    C::Api: RuntimeDcfApi<B, AccountId, u128, NumberFor<B>> + CeruleaAuthoringApi<B, AccountId>,
    BE: Backend<B>,
{
    type Error = Error;

    async fn check_block(
        &self,
        block: BlockCheckParams<B>,
    ) -> std::result::Result<ImportResult, Self::Error> {
        let block_number = block.number.saturated_into::<u32>();
        debug!("Commit Engine import: checking block #{}", block_number);

        let api = self.client.runtime_api();
        // The active set the parent of this block left behind decides.
        let active = api
            .get_active_validators(block.parent_hash)
            .map_err(|reason| {
                sp_consensus::Error::ClientImport(format!(
                "The active validator set failed to load: {:?}. Fix: check that the node runtime \
                 matches the chain specification.",
                reason
            ))
            })?;
        if active.is_empty() {
            error!(
                "Commit Engine import: block #{} arrived with no active validators",
                block_number
            );
            return Ok(ImportResult::imported(false));
        }
        Ok(ImportResult::imported(true))
    }

    async fn import_block(
        &self,
        mut block: BlockImportParams<B>,
    ) -> std::result::Result<ImportResult, Self::Error> {
        let block_number = (*block.header.number()).saturated_into::<u32>();
        let block_hash = block.header.hash();

        if let Some(ref store) = self.checkpoint_store {
            let mut hash_bytes = [0u8; 32];
            let raw = block_hash.as_ref();
            let copy_len = raw.len().min(32);
            hash_bytes[..copy_len].copy_from_slice(&raw[..copy_len]);
            let guard = store.read();
            if let Err(reason) = guard.accepts_block(block_number, &hash_bytes) {
                error!(
                    "Commit Engine import: block #{} rejected by CheckpointStore: {}",
                    block_number, reason
                );
                return Err(sp_consensus::Error::ClientImport(reason.to_string()));
            }
            // CHN-073: Enforce checkpoint anchoring against deep reorganisations.
            let best_number = self.client.info().best_number.saturated_into::<u32>();
            let parent_number = block_number.saturating_sub(1);
            if parent_number < best_number {
                if let Err(reason) = guard.accepts_reorganisation(parent_number) {
                    error!(
                        "Commit Engine import: reorg at parent #{} rejected by CheckpointStore: {}",
                        parent_number, reason
                    );
                    return Err(sp_consensus::Error::ClientImport(reason.to_string()));
                }
            }
        }

        let authorship = self.verify_authorship(&block.header).map_err(|reason| {
            error!(
                "Commit Engine import: block #{} rejected. {}",
                block_number, reason
            );
            sp_consensus::Error::ClientImport(reason)
        })?;

        block.fork_choice = Some(sc_consensus::ForkChoiceStrategy::LongestChain);

        info!(
            "Commit Engine import: block #{} ({:?}) sealed by {:?} at slot {} rank {}",
            block_number, block_hash, authorship.author, authorship.slot.0, authorship.rank
        );

        Ok(ImportResult::Imported(sc_consensus::ImportedAux {
            header_only: false,
            clear_justification_requests: false,
            needs_justification: false,
            bad_justification: false,
            is_new_best: true,
        }))
    }
}

#[async_trait::async_trait]
impl<B, C, BE> Verifier<B> for DcfImportQueue<B, C, BE>
where
    B: BlockTrait,
    C: ProvideRuntimeApi<B> + HeaderBackend<B> + Send + Sync + 'static,
    C::Api: RuntimeDcfApi<B, AccountId, u128, NumberFor<B>> + CeruleaAuthoringApi<B, AccountId>,
    BE: Backend<B>,
{
    async fn verify(
        &self,
        mut block: BlockImportParams<B>,
    ) -> Result<BlockImportParams<B>, String> {
        let block_number = (*block.header.number()).saturated_into::<u32>();
        // A block a little ahead of the claimed moment waits until the moment
        // arrives, so a small difference between two clocks costs a short
        // wait rather than the peer that relayed the block.
        if let Some(seal) = extract_seal(&block.header) {
            let rank_timeout = self
                .client
                .runtime_api()
                .get_authoring_rank_timeout_ms(*block.header.parent_hash())
                .unwrap_or_else(|_| AuthoringPolicy::standard().rank_timeout_ms);
            if let Some(wait) =
                early_wait_ms(seal.claim.moment_ms, crate::clock::now_ms(), rank_timeout)
            {
                debug!(
                    "Commit Engine import: block #{} claims a moment {} milliseconds ahead; waiting",
                    block_number, wait
                );
                tokio::time::sleep(std::time::Duration::from_millis(wait)).await;
            }
        }
        let authorship = self.verify_authorship(&block.header)?;
        self.verify_aggregate_commit_digest(&block.header, block.body.as_deref())?;
        self.verify_domain_roots(&block.header, block.body.as_deref())?;
        debug!(
            "Commit Engine import: block #{} passed the seal checks at slot {} rank {}",
            block_number, authorship.slot.0, authorship.rank
        );
        // The seal travels as a post digest, the same way the author imports
        // its own block. Execution reads the header without the seal, so the
        // digest the runtime counts matches the digest the author built. The
        // block keeps the hash it arrived under.
        if block.post_digests.is_empty() {
            let arrived_hash = block.header.hash();
            let seal_item = block
                .header
                .digest()
                .logs()
                .iter()
                .rev()
                .find(|item| is_cerulea_seal(item))
                .cloned();
            if let Some(item) = seal_item {
                block.header = strip_seal(&block.header);
                block.post_digests.push(item);
                if block.post_header().hash() != arrived_hash {
                    return Err(format!(
                        "Block {} carries its Cerulea seal ahead of another digest item. \
                         Fix: produce the block on a node that places the seal last.",
                        block_number
                    ));
                }
                block.post_hash = Some(arrived_hash);
            }
        }
        if block.fork_choice.is_none() {
            block.fork_choice = Some(sc_consensus::ForkChoiceStrategy::LongestChain);
        }
        Ok(block)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engines::authoring::draw::{draw, verify_result};
    use crate::engines::authoring::seal::{check_seal_signature, seal_and_apply, SealClaim};
    use crate::engines::Rank;
    use crate::CERULEA_KEY_TYPE;
    use sp_core::{ed25519, sr25519, Pair as PairTrait};
    use sp_keystore::testing::MemoryKeystore;
    use sp_keystore::{Keystore, KeystorePtr};
    use sp_runtime::generic::{Digest, DigestItem, Header};
    use sp_runtime::traits::BlakeTwo256;
    use std::sync::Arc;

    type TestHeader = Header<u32, BlakeTwo256>;

    fn header(number: u32) -> TestHeader {
        TestHeader::new(
            number,
            Default::default(),
            Default::default(),
            Default::default(),
            Digest::default(),
        )
    }

    fn keystore() -> KeystorePtr {
        Arc::new(MemoryKeystore::new())
    }

    #[test]
    fn a_header_without_a_seal_carries_no_author() {
        let head = header(4);
        assert!(extract_seal(&head).is_none());
    }

    #[test]
    fn an_unsigned_author_digest_carries_no_authorship() {
        // Earlier releases named the author in an unsigned digest item. Import
        // reads the seal alone, so an unsigned item names nobody.
        let mut head = header(4);
        let author = AccountId::from([9u8; 32]);
        head.digest_mut().push(DigestItem::PreRuntime(
            crate::CERULEA_ENGINE_ID,
            codec::Encode::encode(&author),
        ));
        head.digest_mut().push(DigestItem::Consensus(
            crate::CERULEA_ENGINE_ID,
            codec::Encode::encode(&author),
        ));
        assert!(extract_seal(&head).is_none());
    }

    #[test]
    fn a_sealed_header_reads_back_its_author_account() {
        let keystore = keystore();
        let seal_key = keystore
            .ed25519_generate_new(CERULEA_KEY_TYPE, Some("//Cerulea//author"))
            .expect("the keystore generates a key");
        let draw_pair = sr25519::Pair::from_seed(&[5u8; 32]);
        let mut head = header(4);
        let seed = derive_slot_seed(head.parent_hash().as_ref(), Slot(4));
        let input = DrawInput::new(Slot(4), seed);
        let claim = SealClaim::new(Slot(4), Rank::FIRST, seal_key, draw(&draw_pair, &input), 0);
        let seal = seal_and_apply(&keystore, &mut head, claim).expect("the keystore seals it");
        assert_eq!(author_account(&seal), AccountId::from(seal_key.0));
        check_seal_signature(&head, &seal).expect("the seal checks out");
        verify_result(&input, &seal.claim.draw).expect("the draw checks out");
    }

    #[test]
    fn a_seal_from_another_key_fails_the_signature_check() {
        let keystore = keystore();
        let seal_key = keystore
            .ed25519_generate_new(CERULEA_KEY_TYPE, Some("//Cerulea//author"))
            .expect("the keystore generates a key");
        let draw_pair = sr25519::Pair::from_seed(&[5u8; 32]);
        let mut head = header(4);
        let seed = derive_slot_seed(head.parent_hash().as_ref(), Slot(4));
        let input = DrawInput::new(Slot(4), seed);
        let claim = SealClaim::new(Slot(4), Rank::FIRST, seal_key, draw(&draw_pair, &input), 0);
        let seal = seal_and_apply(&keystore, &mut head, claim).expect("the keystore seals it");
        let mut forged = seal.clone();
        forged.claim.author = ed25519::Pair::from_seed(&[1u8; 32]).public();
        assert!(check_seal_signature(&head, &forged).is_err());
    }

    #[test]
    fn the_slot_seed_follows_the_parent_hash_and_the_slot() {
        let one = derive_slot_seed(&[1u8; 32], Slot(4));
        let two = derive_slot_seed(&[2u8; 32], Slot(4));
        let three = derive_slot_seed(&[1u8; 32], Slot(5));
        assert_ne!(one, two);
        assert_ne!(one, three);
        assert_eq!(one, derive_slot_seed(&[1u8; 32], Slot(4)));
    }

    /// A block a little ahead of the local clock waits; a block far ahead
    /// does not.
    #[test]
    fn a_block_slightly_ahead_waits_and_a_block_far_ahead_does_not() {
        let rank = crate::engines::authoring::fallback::DEFAULT_RANK_TIMEOUT_MS;
        // Inside the allowance: no wait.
        assert_eq!(super::early_wait_ms(10_400, 10_000, rank), None);
        assert_eq!(super::early_wait_ms(10_500, 10_000, rank), None);
        assert_eq!(super::early_wait_ms(10_501, 10_000, rank), Some(501));
        assert_eq!(super::early_wait_ms(10_800, 10_000, rank), Some(800));
        // The bound is the rank timeout.
        assert_eq!(super::early_wait_ms(11_500, 10_000, rank), Some(1_500));
        assert_eq!(super::early_wait_ms(11_501, 10_000, rank), None);
        // A clock thirty seconds fast: no wait, the arrival check refuses.
        assert_eq!(super::early_wait_ms(40_000, 10_000, rank), None);
        // A block from the past: no wait.
        assert_eq!(super::early_wait_ms(9_000, 10_000, rank), None);
    }

    /// A block is checked against the state its parent left behind.
    ///
    /// The best block of the node plays no part, so two nodes on two forks
    /// reach the same answer for one block.
    #[test]
    fn a_block_is_checked_against_the_state_of_its_parent() {
        let parent = sp_core::H256::repeat_byte(7);
        let best = sp_core::H256::repeat_byte(9);
        let child = Header::<u64, BlakeTwo256>::new(
            12,
            Default::default(),
            Default::default(),
            parent,
            Digest::default(),
        );
        let known =
            |held: sp_core::H256| -> Result<bool, String> { Ok(held == parent || held == best) };
        assert_eq!(super::verification_state(&child, known), Ok(parent));

        let unknown = |_: sp_core::H256| -> Result<bool, String> { Ok(false) };
        let error =
            super::verification_state(&child, unknown).expect_err("an unknown parent waits");
        assert!(error.contains("before its parent"), "{error}");
        assert!(error.contains("Fix:"), "{error}");

        let broken = |_: sp_core::H256| -> Result<bool, String> { Err("closed".into()) };
        assert!(super::verification_state(&child, broken).is_err());
    }

    #[test]
    fn keystore_derived_bls_keys_assemble_and_verify_header_digest() {
        use crate::engines::commit::{
            cast_bls_vote, derive_bls_keypair_from_keystore, AggregateSignature,
            BlsSignatureCollector, SCHEME_BLS_V2,
        };
        use crate::engines::{Slot, TrustScore};
        use sp_keystore::testing::MemoryKeystore;
        use sp_keystore::{Keystore, KeystorePtr};
        use std::sync::Arc;

        let mut secrets = Vec::new();
        let mut bls_set = Vec::new();
        for i in 0..4u8 {
            let ks: KeystorePtr = Arc::new(MemoryKeystore::new());
            let seal = ks
                .ed25519_generate_new(crate::CERULEA_KEY_TYPE, Some(&format!("//Cerulea//bls//{i}")))
                .expect("ed25519 keygen");
            let (sk, pk) = derive_bls_keypair_from_keystore(&ks, &seal).expect("BLS derivation");
            // Calling again with the same keystore key produces the exact same BLS keypair.
            let (_, pk2) = derive_bls_keypair_from_keystore(&ks, &seal).expect("deterministic");
            assert_eq!(pk, pk2);
            secrets.push(sk);
            bls_set.push((pk, TrustScore::from_percent(100)));
        }

        let slot = Slot(7);
        let block_hash = [42u8; 32];
        let mut collector =
            BlsSignatureCollector::open(slot, block_hash, &bls_set, 0, 1_000).expect("collector");
        let members = collector.members().to_vec();
        for sk in &secrets {
            collector
                .accept(cast_bls_vote(sk, slot, block_hash), 50)
                .expect("admitted");
        }
        let agg = AggregateSignature::assemble_bls(&collector).expect("assembles");
        assert_eq!(agg.scheme, SCHEME_BLS_V2);

        let digest = Digest {
            logs: vec![agg.digest_item()],
        };
        let header = Header::<u64, BlakeTwo256>::new(
            1,
            Default::default(),
            Default::default(),
            sp_core::H256::repeat_byte(1),
            digest,
        );
        let decoded = AggregateSignature::from_digest(header.digest()).expect("digest present");
        decoded.verify_bls(&members).expect("header BLS digest verifies");
    }
}
