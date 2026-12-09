//! Cerulea Intelligence contribution (CHN-086..CHN-089).
//!
//! Off by default behind the `intelligence` Cargo feature. When enabled:
//! - Contribution stays absent unless determinism is proven (two validators
//!   running the same task produce identical bytes with pinned weights, fixed
//!   seed, fixed-point arithmetic, and a pinned runtime).
//! - Tasks come from real Cerulea Intelligence workloads; generated tasks carry
//!   no contribution.
//! - Results are accepted provisionally, challenged inside a window, re-executed
//!   by a randomly drawn committee, and the losing side carries the penalty.
//! - Contribution reports a share of one; a raw result above the ceiling holds
//!   at the ceiling, raises the validator's fault count, and reports the event.

use codec::{Decode, Encode, MaxEncodedLen};
use frame_support::pallet_prelude::RuntimeDebug;
use scale_info::TypeInfo;
use sp_runtime::Perbill;

/// Maximum intelligence contribution (a share of one).
pub const INTELLIGENCE_CEILING: Perbill = Perbill::one();

/// Whether an inference task comes from a real workload or was generated.
#[derive(
    Encode,
    Decode,
    Clone,
    Copy,
    PartialEq,
    Eq,
    RuntimeDebug,
    TypeInfo,
    MaxEncodedLen,
    frame_support::__private::codec::DecodeWithMemTracking,
)]
pub enum WorkloadKind {
    RealWorkload,
    Generated,
}

/// Proof that two validators executing the same task with pinned parameters
/// produced identical output bytes (CHN-087).
#[derive(
    Encode,
    Decode,
    Clone,
    Copy,
    PartialEq,
    Eq,
    RuntimeDebug,
    TypeInfo,
    MaxEncodedLen,
    frame_support::__private::codec::DecodeWithMemTracking,
)]
pub struct DeterminismProof {
    pub pinned_weights_hash: [u8; 32],
    pub fixed_seed: [u8; 32],
    pub fixed_point_arithmetic: bool,
    pub pinned_runtime_hash: [u8; 32],
    pub validator_a_output: [u8; 32],
    pub validator_b_output: [u8; 32],
}

impl DeterminismProof {
    /// Returns `true` only when every determinism condition holds and both
    /// validators produced identical bytes.
    pub fn is_proven(&self) -> bool {
        self.fixed_point_arithmetic
            && self.pinned_weights_hash != [0u8; 32]
            && self.pinned_runtime_hash != [0u8; 32]
            && self.validator_a_output == self.validator_b_output
    }
}

/// Provisional intelligence task record subject to challenge (CHN-088).
#[derive(
    Encode,
    Decode,
    Clone,
    PartialEq,
    Eq,
    RuntimeDebug,
    TypeInfo,
    MaxEncodedLen,
    frame_support::__private::codec::DecodeWithMemTracking,
)]
pub struct ProvisionalTask<AccountId> {
    pub submitter: AccountId,
    pub output_hash: [u8; 32],
    pub window_end: u32,
    pub challenger: Option<AccountId>,
    pub settled: bool,
}

/// Outcome of a challenged intelligence task re-execution.
#[derive(Clone, Copy, PartialEq, Eq, RuntimeDebug)]
pub enum ChallengeOutcome {
    /// Committee matched the provisional output; challenger loses and is penalised.
    SubmitterUpheld,
    /// Committee differed from the provisional output; submitter loses and is penalised.
    SubmitterFaulted,
}

/// Evaluate the intelligence contribution as a share of one (CHN-087, CHN-088, CHN-089).
///
/// Returns `(clamped_share, ceiling_exceeded)`.
pub fn evaluate_contribution(
    raw_parts_per_billion: u64,
    determinism: &DeterminismProof,
    workload: WorkloadKind,
) -> (Perbill, bool) {
    if workload != WorkloadKind::RealWorkload || !determinism.is_proven() {
        return (Perbill::zero(), false);
    }
    let ceiling = INTELLIGENCE_CEILING.deconstruct() as u64;
    if raw_parts_per_billion > ceiling {
        (INTELLIGENCE_CEILING, true)
    } else {
        (Perbill::from_parts(raw_parts_per_billion as u32), false)
    }
}

/// Settle a challenged task against the randomly drawn committee's re-execution hash.
pub fn settle_challenge(provisional_hash: [u8; 32], committee_hash: [u8; 32]) -> ChallengeOutcome {
    if provisional_hash == committee_hash {
        ChallengeOutcome::SubmitterUpheld
    } else {
        ChallengeOutcome::SubmitterFaulted
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn valid_proof() -> DeterminismProof {
        DeterminismProof {
            pinned_weights_hash: [1u8; 32],
            fixed_seed: [2u8; 32],
            fixed_point_arithmetic: true,
            pinned_runtime_hash: [3u8; 32],
            validator_a_output: [4u8; 32],
            validator_b_output: [4u8; 32],
        }
    }

    #[test]
    fn non_deterministic_or_generated_task_gives_zero_contribution() {
        let mut bad = valid_proof();
        bad.validator_b_output = [9u8; 32];
        assert_eq!(
            evaluate_contribution(500_000_000, &bad, WorkloadKind::RealWorkload),
            (Perbill::zero(), false)
        );
        assert_eq!(
            evaluate_contribution(500_000_000, &valid_proof(), WorkloadKind::Generated),
            (Perbill::zero(), false)
        );
    }

    #[test]
    fn raw_above_ceiling_clamps_and_flags_fault() {
        let (share, exceeded) =
            evaluate_contribution(1_500_000_000, &valid_proof(), WorkloadKind::RealWorkload);
        assert_eq!(share, INTELLIGENCE_CEILING);
        assert!(exceeded);
    }
}
