//! Verification sampling worker for live validator nodes (`CHN-041`).
//!
//! Mirrors the Custody Engine answer task (`custody_answer.rs`): on each new
//! block, the worker deterministically draws sampled transaction indices via
//! `pallet_cerulea_dcf::engines::standing::sampling::draw_sample`, deduplicates
//! processed blocks with a bounded memory set, and returns a structured report
//! for re-execution and standing submission.

use pallet_cerulea_dcf::engines::standing::sampling::draw_sample;
use sp_core::H256;
use std::collections::BTreeSet;

/// Default number of transactions sampled per block when the block carries
/// enough transactions.
pub const DEFAULT_SAMPLE_SIZE: u32 = 4;

/// Maximum number of recent blocks remembered to avoid duplicate sampling.
pub const SAMPLED_MEMORY: usize = 256;

/// One deterministic verification sampling plan derived for a block.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SamplingPlan {
    /// Block hash used as the deterministic draw seed.
    pub block_hash: H256,
    /// Round number (block height).
    pub round: u64,
    /// Distinct transaction positions selected for re-execution.
    pub positions: Vec<u32>,
}

/// Stateful helper that ensures each validator samples each block at most once.
#[derive(Debug, Default)]
pub struct VerificationSampler {
    seen: BTreeSet<u64>,
}

impl VerificationSampler {
    /// Create a fresh verification sampler.
    pub fn new() -> Self {
        Self {
            seen: BTreeSet::new(),
        }
    }

    /// Derive the deterministic sampling plan for a block if it has not been
    /// sampled yet. Returns `None` for already-sampled rounds or empty blocks.
    pub fn plan_block(
        &mut self,
        block_hash: H256,
        round: u64,
        tx_count: u32,
        sample_size: u32,
    ) -> Option<SamplingPlan> {
        if tx_count == 0 || sample_size == 0 || self.seen.contains(&round) {
            return None;
        }
        let positions = draw_sample(block_hash, round, tx_count, sample_size);
        if positions.is_empty() {
            return None;
        }
        self.seen.insert(round);
        while self.seen.len() > SAMPLED_MEMORY {
            if let Some(&oldest) = self.seen.iter().next() {
                self.seen.remove(&oldest);
            }
        }
        Some(SamplingPlan {
            block_hash,
            round,
            positions,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sampler_is_deterministic_and_deduplicates_rounds() {
        let hash = H256::repeat_byte(0x42);
        let mut a = VerificationSampler::new();
        let mut b = VerificationSampler::new();

        let p1 = a.plan_block(hash, 7, 16, DEFAULT_SAMPLE_SIZE).expect("plan");
        let p2 = b.plan_block(hash, 7, 16, DEFAULT_SAMPLE_SIZE).expect("plan");
        assert_eq!(p1, p2);
        assert_eq!(p1.positions.len(), DEFAULT_SAMPLE_SIZE as usize);
        assert!(a.plan_block(hash, 7, 16, DEFAULT_SAMPLE_SIZE).is_none());
    }
}
