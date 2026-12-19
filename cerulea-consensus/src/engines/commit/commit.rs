//! Single-round commitment per domain.
//!
//! Agreement completes in one round. The author collects signatures, combines
//! them and publishes the aggregate. A conflict domain commits as soon as the
//! aggregated Trust Score weight crosses the threshold for the highest
//! transaction class present in that domain.
//!
//! Per-domain commitment is what lets one deployment carry several agreement
//! points at once. A domain holding a warehouse scan commits at the routine
//! threshold. A domain holding a treasury movement in the same block waits for
//! the financial threshold. The scan therefore becomes irreversible ahead of
//! the movement without a second round and without a second chain.
//!
//! # Safety
//!
//! Every threshold sits above half the total weight. Two sets of signers each
//! carrying more than half the weight share at least one member. A validator
//! signs one block per slot, so two blocks at one height never both cross a
//! threshold. That is what keeps two conflicting blocks from committing
//! together.

use std::collections::BTreeMap;

use sp_core::ed25519;

use super::aggregate::AggregateSignature;
use crate::engines::{
    CommitEngine, ConflictDomain, Engine, EngineError, EngineKind, Slot, TransactionClass,
    TrustScore, CONSTITUTIONAL_THRESHOLD_PERCENT, FINANCIAL_THRESHOLD_PERCENT,
    ROUTINE_THRESHOLD_PERCENT, STRUCTURAL_THRESHOLD_PERCENT,
};

/// The lowest threshold any class carries, in percent.
///
/// Every threshold sits above half the total weight. Two signer sets above half
/// share a member, so two conflicting blocks never both commit.
pub const THRESHOLD_FLOOR_PERCENT: u8 = 51;

/// The threshold each transaction class requires.
///
/// The deployment profile carries this table. The Assurance Engine applies it.
/// The Amendment Engine governs a change.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ThresholdTable {
    routine: u8,
    financial: u8,
    structural: u8,
    constitutional: u8,
}

impl Default for ThresholdTable {
    fn default() -> Self {
        ThresholdTable::standard()
    }
}

impl ThresholdTable {
    /// The table a deployment starts from.
    pub const fn standard() -> Self {
        ThresholdTable {
            routine: ROUTINE_THRESHOLD_PERCENT,
            financial: FINANCIAL_THRESHOLD_PERCENT,
            structural: STRUCTURAL_THRESHOLD_PERCENT,
            constitutional: CONSTITUTIONAL_THRESHOLD_PERCENT,
        }
    }

    /// Build a table from four percentages.
    ///
    /// Each value holds at or above the floor and at or below one hundred. A
    /// value below the floor rises to the floor.
    pub fn new(routine: u8, financial: u8, structural: u8, constitutional: u8) -> Self {
        let hold = |percent: u8| percent.clamp(THRESHOLD_FLOOR_PERCENT, 100);
        ThresholdTable {
            routine: hold(routine),
            financial: hold(financial),
            structural: hold(structural),
            constitutional: hold(constitutional),
        }
    }

    /// The threshold one class requires, in percent.
    pub const fn percent_for(&self, class: TransactionClass) -> u8 {
        match class {
            TransactionClass::Routine => self.routine,
            TransactionClass::Financial => self.financial,
            TransactionClass::Structural => self.structural,
            TransactionClass::Constitutional => self.constitutional,
        }
    }

    /// The table as the four class entries.
    pub const fn entries(&self) -> [(TransactionClass, u8); 4] {
        [
            (TransactionClass::Routine, self.routine),
            (TransactionClass::Financial, self.financial),
            (TransactionClass::Structural, self.structural),
            (TransactionClass::Constitutional, self.constitutional),
        ]
    }

    /// Report whether every entry sits at or above the floor.
    pub const fn respects_the_floor(&self) -> bool {
        self.routine >= THRESHOLD_FLOOR_PERCENT
            && self.financial >= THRESHOLD_FLOOR_PERCENT
            && self.structural >= THRESHOLD_FLOOR_PERCENT
            && self.constitutional >= THRESHOLD_FLOOR_PERCENT
    }
}

/// Report whether a weight crosses a threshold over a total.
///
/// The comparison multiplies rather than divides, so no rounding step loses a
/// vote.
pub const fn crosses(signed: u128, total: u128, percent: u8) -> bool {
    if total == 0 {
        return false;
    }
    signed.saturating_mul(100) >= total.saturating_mul(percent as u128)
}

/// What one domain reached.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct DomainCommitment {
    /// The position the domain held in the domain list.
    pub domain: usize,
    /// The highest transaction class the domain carried.
    pub highest_class: TransactionClass,
    /// The share the class requires, in percent.
    pub required_percent: u8,
    /// The Trust Score weight the signers carried.
    pub signed_weight: u128,
    /// The Trust Score weight the whole set carries.
    pub total_weight: u128,
    /// Whether the domain committed.
    pub committed: bool,
}

/// The Commit Engine tally for one block.
///
/// The tally holds the weight each signer carries. A validator counts once. The
/// tally answers whether a class threshold is crossed.
#[derive(Clone, Debug)]
pub struct DomainCommitter {
    slot: Slot,
    block_hash: [u8; 32],
    table: ThresholdTable,
    total_weight: u128,
    signers: BTreeMap<ed25519::Public, TrustScore>,
}

impl DomainCommitter {
    /// Open a tally for one block.
    pub fn open(
        slot: Slot,
        block_hash: [u8; 32],
        total_weight: u128,
        table: ThresholdTable,
    ) -> Result<Self, EngineError> {
        if total_weight == 0 {
            return Err(EngineError::EmptyValidatorSet);
        }
        Ok(DomainCommitter {
            slot,
            block_hash,
            table,
            total_weight,
            signers: BTreeMap::new(),
        })
    }

    /// Open a tally over a validator set.
    pub fn over_set(
        slot: Slot,
        block_hash: [u8; 32],
        weights: &[TrustScore],
        table: ThresholdTable,
    ) -> Result<Self, EngineError> {
        let total = weights.iter().map(|weight| weight.weight()).sum();
        DomainCommitter::open(slot, block_hash, total, table)
    }

    /// The slot this tally serves.
    pub fn slot(&self) -> Slot {
        self.slot
    }

    /// The block this tally serves.
    pub fn block_hash(&self) -> [u8; 32] {
        self.block_hash
    }

    /// The threshold table this tally applies.
    pub fn table(&self) -> ThresholdTable {
        self.table
    }

    /// The Trust Score weight the signers carry.
    pub fn signed_weight(&self) -> u128 {
        self.signers.values().map(|weight| weight.weight()).sum()
    }

    /// The Trust Score weight the whole set carries.
    pub fn total_weight(&self) -> u128 {
        self.total_weight
    }

    /// The number of validators that signed.
    pub fn signer_count(&self) -> usize {
        self.signers.len()
    }

    /// The share the signers carry, in percent.
    pub fn signed_percent(&self) -> u8 {
        if self.total_weight == 0 {
            return 0;
        }
        let share = self.signed_weight().saturating_mul(100) / self.total_weight;
        share.min(100) as u8
    }

    /// Take the signers from one published aggregate.
    ///
    /// The set arrives in the order the collector held. The call checks the
    /// envelope before it counts anything.
    pub fn absorb_aggregate(
        &mut self,
        aggregate: &AggregateSignature,
        members: &[ed25519::Public],
        weights: &[TrustScore],
    ) -> Result<usize, EngineError> {
        if aggregate.slot != self.slot {
            return Err(EngineError::VoteSlotMismatch {
                claimed: aggregate.slot.0,
                expected: self.slot.0,
            });
        }
        if aggregate.block_hash != self.block_hash {
            return Err(EngineError::VoteBlockMismatch { slot: self.slot.0 });
        }
        aggregate.verify(members)?;
        let mut taken = 0;
        for position in aggregate.signers.positions() {
            let validator = match members.get(position) {
                Some(key) => *key,
                None => continue,
            };
            let weight = weights.get(position).copied().unwrap_or_default();
            if self.add_signer(validator, weight)? {
                taken += 1;
            }
        }
        Ok(taken)
    }

    /// Take the signers from a `SCHEME_BLS_V2` fixed-size BLS12-381 aggregate,
    /// verifying the aggregate against `bls_members` and recording each
    /// signing validator's `validator_ids[position]` and `weights[position]`.
    pub fn absorb_aggregate_bls(
        &mut self,
        aggregate: &AggregateSignature,
        bls_members: &[super::collect::BlsPublicKey],
        validator_ids: &[ed25519::Public],
        weights: &[TrustScore],
    ) -> Result<usize, EngineError> {
        if aggregate.slot != self.slot {
            return Err(EngineError::VoteSlotMismatch {
                claimed: aggregate.slot.0,
                expected: self.slot.0,
            });
        }
        if aggregate.block_hash != self.block_hash {
            return Err(EngineError::VoteBlockMismatch { slot: self.slot.0 });
        }
        if bls_members.len() != validator_ids.len() {
            return Err(EngineError::AggregateBitmapMalformed);
        }
        aggregate.verify_bls(bls_members)?;
        let mut taken = 0;
        for position in aggregate.signers.positions() {
            let validator = match validator_ids.get(position) {
                Some(key) => *key,
                None => continue,
            };
            let weight = weights.get(position).copied().unwrap_or_default();
            if self.add_signer(validator, weight)? {
                taken += 1;
            }
        }
        Ok(taken)
    }

    /// Settle one domain against the tally.
    pub fn settle(&self, domain: usize, highest_class: TransactionClass) -> DomainCommitment {
        let required_percent = self.table.percent_for(highest_class);
        let signed_weight = self.signed_weight();
        DomainCommitment {
            domain,
            highest_class,
            required_percent,
            signed_weight,
            total_weight: self.total_weight,
            committed: crosses(signed_weight, self.total_weight, required_percent),
        }
    }

    /// Settle every domain of one block against the tally.
    pub fn settle_all(&self, domains: &[ConflictDomain]) -> Vec<DomainCommitment> {
        domains
            .iter()
            .enumerate()
            .map(|(position, domain)| self.settle(position, domain.highest_class))
            .collect()
    }
}

impl Engine for DomainCommitter {
    const KIND: EngineKind = EngineKind::Commit;
}

impl CommitEngine for DomainCommitter {
    type ValidatorId = ed25519::Public;

    fn add_signer(
        &mut self,
        validator: Self::ValidatorId,
        weight: TrustScore,
    ) -> Result<bool, EngineError> {
        if self.signers.contains_key(&validator) {
            return Ok(false);
        }
        self.signers.insert(validator, weight);
        Ok(true)
    }

    fn crossed(&self, class: TransactionClass) -> bool {
        crosses(
            self.signed_weight(),
            self.total_weight,
            self.table.percent_for(class),
        )
    }
}

#[cfg(test)]
#[path = "commit_tests.rs"]
mod tests;
