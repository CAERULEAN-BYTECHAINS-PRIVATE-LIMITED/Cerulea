//! Seal verification on block import.
//!
//! Import checks three conditions before a block joins the chain.
//!
//! 1. **Membership.** The named author sits in the committee drawn for that
//!    slot.
//! 2. **Signature.** The seal verifies against the author public key.
//! 3. **Timing.** The rank the author claimed holds the slot at the moment the
//!    block carries.
//!
//! A block failing any condition never imports. Together the three conditions
//! close the forgeable authorship defect. A node without the author key cannot
//! produce the signature. A node with a key outside the committee cannot pass
//! the membership check. A node inside the committee cannot author ahead of its
//! rank window.

use std::collections::BTreeMap;

use sp_core::{ed25519, sr25519};
use sp_runtime::traits::Header as HeaderT;

use super::committee::SlotCommittee;
use super::draw::{verify_result, DrawInput};
use super::fallback::SlotSchedule;
use super::seal::{check_seal_signature, extract_seal, BlockSeal, ValidatorKeys};
use crate::engines::{EngineError, Rank, Slot, TrustScore};

/// The registry of validator key pairs.
///
/// The Admission Engine records the draw key and the seal key of each validator
/// when the validator joins the set. Import reads the pair back to confirm that
/// the seal key named in a block belongs to the validator that drew the slot.
pub trait ValidatorRegistry {
    /// The seal key recorded against one draw key.
    fn seal_key_of(&self, draw: &sr25519::Public) -> Option<ed25519::Public>;
}

/// A registry of validator key pairs held in memory.
///
/// The registry also records the commit weight of each validator. That weight
/// is the Trust Score the Standing Engine composes. Stake enters no part of it.
/// The Commit Engine opens its tally over the weights recorded here, so the
/// node and the chain read one figure.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct KeyRegistry {
    pairs: BTreeMap<sr25519::Public, ed25519::Public>,
    weights: BTreeMap<sr25519::Public, TrustScore>,
}

impl KeyRegistry {
    /// Start an empty registry.
    pub fn new() -> Self {
        KeyRegistry {
            pairs: BTreeMap::new(),
            weights: BTreeMap::new(),
        }
    }

    /// Record one validator key pair.
    pub fn record(&mut self, keys: ValidatorKeys) {
        self.pairs.insert(keys.draw, keys.seal);
    }

    /// Record one validator key pair beside the Trust Score it carries.
    pub fn record_weighted(&mut self, keys: ValidatorKeys, weight: TrustScore) {
        self.pairs.insert(keys.draw, keys.seal);
        self.weights.insert(keys.draw, weight);
    }

    /// Build a registry from a list of key pairs.
    pub fn from_pairs(pairs: impl IntoIterator<Item = ValidatorKeys>) -> Self {
        let mut registry = KeyRegistry::new();
        for keys in pairs {
            registry.record(keys);
        }
        registry
    }

    /// Build a registry from key pairs that each carry a Trust Score.
    pub fn from_weighted_pairs(
        pairs: impl IntoIterator<Item = (ValidatorKeys, TrustScore)>,
    ) -> Self {
        let mut registry = KeyRegistry::new();
        for (keys, weight) in pairs {
            registry.record_weighted(keys, weight);
        }
        registry
    }

    /// The Trust Score recorded against one draw key.
    ///
    /// A validator the registry holds no score for reads as absent. The node
    /// records a score as soon as the chain answers with one.
    pub fn weight_of(&self, draw: &sr25519::Public) -> Option<TrustScore> {
        self.weights.get(draw).copied()
    }

    /// Every Trust Score the registry records, in draw key order.
    pub fn weights(&self) -> Vec<TrustScore> {
        self.weights.values().copied().collect()
    }

    /// The Trust Score weight of the whole recorded set.
    ///
    /// The Commit Engine compares aggregated signer weight against a share of
    /// this total.
    pub fn total_weight(&self) -> u128 {
        self.weights.values().map(|weight| weight.weight()).sum()
    }

    /// The number of validators recorded.
    pub fn len(&self) -> usize {
        self.pairs.len()
    }

    /// Report whether the registry records zero validators.
    pub fn is_empty(&self) -> bool {
        self.pairs.is_empty()
    }
}

impl ValidatorRegistry for KeyRegistry {
    fn seal_key_of(&self, draw: &sr25519::Public) -> Option<ed25519::Public> {
        self.pairs.get(draw).copied()
    }
}

/// Everything import needs to check one block.
#[derive(Clone, Debug)]
pub struct SlotContext {
    /// The slot number and slot seed the block serves.
    pub input: DrawInput,
    /// The committee drawn for that slot.
    pub committee: SlotCommittee,
    /// The schedule that sets the rank windows.
    pub schedule: SlotSchedule,
}

impl SlotContext {
    /// Build the context of one slot.
    pub fn new(input: DrawInput, committee: SlotCommittee, schedule: SlotSchedule) -> Self {
        SlotContext {
            input,
            committee,
            schedule,
        }
    }
}

/// What import learned about a block that passed every check.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct VerifiedSeal {
    /// The slot the block serves.
    pub slot: Slot,
    /// The rank the author held.
    pub rank: Rank,
    /// The two keys of the author.
    pub keys: ValidatorKeys,
}

/// Check one block header on import.
///
/// The header carries the seal. The context carries the slot, the committee and
/// the schedule. The moment is the timestamp the block carries, in
/// milliseconds.
pub fn verify_header<H, R>(
    header: &H,
    context: &SlotContext,
    registry: &R,
    moment_ms: u64,
) -> Result<VerifiedSeal, EngineError>
where
    H: HeaderT,
    R: ValidatorRegistry,
{
    let seal = extract_seal(header).ok_or(EngineError::SealAbsent)?;
    verify_seal(header, &seal, context, registry, moment_ms)
}

/// Check one seal against the header it covers.
pub fn verify_seal<H, R>(
    header: &H,
    seal: &BlockSeal,
    context: &SlotContext,
    registry: &R,
    moment_ms: u64,
) -> Result<VerifiedSeal, EngineError>
where
    H: HeaderT,
    R: ValidatorRegistry,
{
    let claim = &seal.claim;
    if claim.slot != context.input.slot {
        return Err(EngineError::SealSlotMismatch {
            claimed: claim.slot.0,
            expected: context.input.slot.0,
        });
    }

    // The author claims a slot draw. The proof travels with the claim.
    verify_result(&context.input, &claim.draw)?;

    // Condition one. The named author sits in the committee for that slot.
    let drawn = claim.draw.validator;
    let held = context
        .committee
        .rank_of(&drawn)
        .ok_or(EngineError::AuthorOutsideCommittee { slot: claim.slot.0 })?;
    if held != claim.rank {
        return Err(EngineError::RankMismatch {
            claimed: claim.rank.0,
            held: held.0,
        });
    }

    // The seal key named in the claim belongs to the validator that drew.
    let recorded = registry
        .seal_key_of(&drawn)
        .ok_or(EngineError::ValidatorKeysUnrecorded)?;
    if recorded != claim.author {
        return Err(EngineError::ValidatorKeysMismatch);
    }

    // Condition two. The seal verifies against that author public key.
    check_seal_signature(header, seal)?;

    // Condition three. The rank claimed matches the timing.
    if !context.schedule.claim_open(claim.rank, moment_ms) {
        return Err(EngineError::RankTimingRejected {
            rank: claim.rank.0,
            moment_ms,
        });
    }

    Ok(VerifiedSeal {
        slot: claim.slot,
        rank: claim.rank,
        keys: claim.keys(),
    })
}

/// The lead a claimed moment may hold over the local clock, in milliseconds.
///
/// Two honest clocks drift apart by a small margin. The allowance covers that
/// margin and stays well below one rank timeout, so a later rank never gains
/// the window of an earlier rank.
pub const ARRIVAL_ALLOWANCE_MS: u64 = 500;

/// Check one seal on arrival against the local clock.
///
/// The seal claims the moment the author took the slot, and the rank window
/// check reads that moment. A claimed moment is only a claim. A committee
/// member at a later rank could name a moment inside its own window and
/// publish the block while an earlier rank still holds the slot. The call
/// therefore also refuses a claimed moment the local clock has yet to reach,
/// beyond the drift allowance. A block fetched long after its slot passes this
/// check, since its claimed moment sits in the past.
pub fn verify_seal_on_arrival<H, R>(
    header: &H,
    seal: &BlockSeal,
    context: &SlotContext,
    registry: &R,
    arrival_ms: u64,
) -> Result<VerifiedSeal, EngineError>
where
    H: HeaderT,
    R: ValidatorRegistry,
{
    let claimed_ms = seal.claim.moment_ms;
    if claimed_ms > arrival_ms.saturating_add(ARRIVAL_ALLOWANCE_MS) {
        return Err(EngineError::SealMomentAhead {
            rank: seal.claim.rank.0,
            claimed_ms,
            arrival_ms,
        });
    }
    verify_seal(header, seal, context, registry, claimed_ms)
}

#[cfg(test)]
#[path = "verify_tests.rs"]
mod tests;
