use std::collections::BTreeMap;

use crate::types::ModuleError;
use crate::validator::require_positive_u128;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VoteChoice {
    For,
    Against,
    Abstain,
}

#[derive(Debug, Default)]
pub struct GovernanceBallot {
    ballots: BTreeMap<String, BTreeMap<String, (VoteChoice, u128)>>,
}

impl GovernanceBallot {
    pub fn cast(
        &mut self,
        proposal_id: &str,
        voter: &str,
        choice: VoteChoice,
        weight: u128,
    ) -> Result<(), ModuleError> {
        require_positive_u128(weight, "vote weight")?;
        let votes = self.ballots.entry(proposal_id.to_string()).or_default();
        if votes.contains_key(voter) {
            return Err(ModuleError::DuplicateVote);
        }
        votes.insert(voter.to_string(), (choice, weight));
        Ok(())
    }

    pub fn tally(&self, proposal_id: &str, quorum: u128) -> (u128, u128, u128, bool) {
        let mut for_v = 0u128;
        let mut against_v = 0u128;
        let mut abstain_v = 0u128;
        if let Some(votes) = self.ballots.get(proposal_id) {
            for (choice, w) in votes.values() {
                match choice {
                    VoteChoice::For => for_v += *w,
                    VoteChoice::Against => against_v += *w,
                    VoteChoice::Abstain => abstain_v += *w,
                }
            }
        }
        let passed = (for_v + against_v + abstain_v) >= quorum && for_v > against_v;
        (for_v, against_v, abstain_v, passed)
    }
}

#[derive(Debug, Default)]
pub struct TreasuryLedger {
    reserves: BTreeMap<String, u128>,
}

impl TreasuryLedger {
    pub fn deposit(&mut self, asset: &str, amount: u128) -> Result<u128, ModuleError> {
        require_positive_u128(amount, "deposit amount")?;
        let next = self.balance(asset).saturating_add(amount);
        self.reserves.insert(asset.to_string(), next);
        Ok(next)
    }

    pub fn payout(&mut self, asset: &str, amount: u128) -> Result<u128, ModuleError> {
        require_positive_u128(amount, "payout amount")?;
        let available = self.balance(asset);
        if available < amount {
            return Err(ModuleError::InsufficientBalance {
                available,
                required: amount,
            });
        }
        let next = available - amount;
        self.reserves.insert(asset.to_string(), next);
        Ok(next)
    }

    pub fn balance(&self, asset: &str) -> u128 {
        self.reserves.get(asset).copied().unwrap_or(0)
    }
}
