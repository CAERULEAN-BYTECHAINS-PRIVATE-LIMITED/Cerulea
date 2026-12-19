//! Committee rank ordering weighted by Trust Score.
//!
//! Each slot draws a committee of five validators. Every eligible validator
//! publishes the draw it produced for that slot together with the proof. The
//! Authoring Engine checks each proof, scales each output by the standing of
//! the validator, sorts the scaled values and takes the five lowest. Those five
//! form the committee in rank order. Rank one authors. Ranks two through five
//! stand by.
//!
//! # How standing scales a draw
//!
//! A raw draw output is a number spread evenly across its range. Scaling
//! multiplies that number by a factor that falls as standing rises. A lower
//! scaled value wins a lower rank.
//!
//! The factor runs from one at zero standing down to one quarter at full
//! standing. A validator with full standing therefore wins a rank far more
//! often than a validator with no standing. A validator with no standing still
//! wins whenever its raw draw lands low enough, so every eligible validator
//! keeps a real chance. Keeping that chance is what lets a new validator build
//! standing through service.

use sp_core::sr25519::Public;

use super::draw::{draw_value, verify_result, DrawInput, DrawResult};
use crate::engines::{
    AuthoringEngine, Committee, CommitteeMember, Engine, EngineError, EngineKind, Rank, TrustScore,
    COMMITTEE_SIZE,
};

/// The floor of the standing scale, in parts per million.
///
/// The floor is what keeps a validator with no standing in the draw. The scale
/// factor at full standing is the floor divided by the floor plus one million.
/// The shared primitives crate carries the value, so the runtime scales the
/// same way.
pub const STANDING_FLOOR: u128 = cerulea_primitives::STANDING_FLOOR;

/// The committee drawn for one slot.
pub type SlotCommittee = Committee<Public>;

/// Scale one raw draw output by the standing of its validator.
///
/// The arithmetic stays exact across the whole number range. The quotient and
/// the remainder scale on their own, so no product ever runs past the range.
pub fn weighted_draw(raw: u128, standing: TrustScore) -> u128 {
    cerulea_primitives::weighted_draw(raw, standing.parts_per_million())
}

/// The Authoring Engine committee builder.
#[derive(Clone, Copy, Debug, Default)]
pub struct CommitteeDraw;

impl CommitteeDraw {
    /// Build a committee builder.
    pub fn new() -> Self {
        CommitteeDraw
    }

    /// Assemble the committee for one slot from the published draws.
    ///
    /// Each draw carries its own proof. A draw that fails its proof leaves the
    /// committee and the call reports the problem. The five lowest scaled
    /// values form the committee in rank order.
    pub fn assemble(
        &self,
        input: &DrawInput,
        entries: &[(DrawResult, TrustScore)],
    ) -> Result<SlotCommittee, EngineError> {
        if entries.is_empty() {
            return Err(EngineError::EmptyValidatorSet);
        }
        let mut scaled: Vec<(u128, Public)> = Vec::with_capacity(entries.len());
        for (result, standing) in entries {
            verify_result(input, result)?;
            scaled.push((
                weighted_draw(draw_value(&result.output), *standing),
                result.validator,
            ));
        }
        Ok(rank_scaled(input, scaled))
    }

    /// Assemble the committee from scaled values that a caller already checked.
    ///
    /// The import path uses this after it checks the published draws once.
    pub fn rank(&self, input: &DrawInput, scaled: Vec<(u128, Public)>) -> SlotCommittee {
        rank_scaled(input, scaled)
    }
}

fn rank_scaled(input: &DrawInput, mut scaled: Vec<(u128, Public)>) -> SlotCommittee {
    // A tie on the scaled value settles on the validator key bytes, so every
    // node reaches the same rank order.
    scaled.sort_by(|left, right| left.0.cmp(&right.0).then(left.1 .0.cmp(&right.1 .0)));
    scaled.dedup_by(|left, right| left.1 == right.1);
    let members = scaled
        .into_iter()
        .take(COMMITTEE_SIZE)
        .enumerate()
        .map(|(position, (weighted_draw, validator))| CommitteeMember {
            validator,
            rank: Rank::from_index(position),
            weighted_draw,
        })
        .collect();
    Committee {
        slot: input.slot,
        members,
    }
}

impl Engine for CommitteeDraw {
    const KIND: EngineKind = EngineKind::Authoring;
}

impl AuthoringEngine for CommitteeDraw {
    type ValidatorId = Public;

    fn committee(
        &self,
        input: &DrawInput,
        entries: &[(DrawResult, TrustScore)],
    ) -> Result<Committee<Self::ValidatorId>, EngineError> {
        self.assemble(input, entries)
    }

    fn scheduled_author<'a>(
        &self,
        committee: &'a Committee<Self::ValidatorId>,
        rank: Rank,
    ) -> Option<&'a Self::ValidatorId> {
        committee.at_rank(rank)
    }
}

#[cfg(test)]
#[path = "committee_tests.rs"]
mod tests;
