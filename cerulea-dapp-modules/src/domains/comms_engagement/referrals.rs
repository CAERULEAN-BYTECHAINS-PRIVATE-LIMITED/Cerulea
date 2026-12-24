use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "referrals",
    title: "Referrals",
    raw_category: "comms-engagement",
    domain: DappDomain::CommsEngagement,
    division: None,
    blurb: "Referral links and reward accounting.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

/// Production-grade Referral engine with unique referral codes,
/// self-referral & duplicate-attribution guards, bps reward accounting,
/// budget cap enforcement, and claimed payout tracking.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ReferralEngine {
    reward_bps: u16,
    budget_remaining: u128,
    code_owner: BTreeMap<String, String>,
    referred_by: BTreeMap<String, String>,
    pending_rewards: BTreeMap<String, u128>,
    claimed_rewards: BTreeMap<String, u128>,
}

impl ReferralEngine {
    pub fn new(reward_bps: u16, initial_budget: u128) -> Result<Self, ModuleError> {
        if reward_bps == 0 || reward_bps > 5_000 {
            return Err(ModuleError::InvalidInput("reward_bps must be 1..=5000.".into()));
        }
        Ok(Self {
            reward_bps,
            budget_remaining: initial_budget,
            code_owner: BTreeMap::new(),
            referred_by: BTreeMap::new(),
            pending_rewards: BTreeMap::new(),
            claimed_rewards: BTreeMap::new(),
        })
    }

    pub fn register_code(&mut self, account: &str, code: &str) -> Result<(), ModuleError> {
        require_non_empty(account, "account")?;
        require_non_empty(code, "code")?;
        let norm = code.trim().to_lowercase();
        if self.code_owner.contains_key(&norm) {
            return Err(ModuleError::AlreadyExists("Referral code already registered.".into()));
        }
        self.code_owner.insert(norm, account.to_string());
        Ok(())
    }

    pub fn attribute_signup(&mut self, invitee: &str, code: &str) -> Result<String, ModuleError> {
        require_non_empty(invitee, "invitee")?;
        if self.referred_by.contains_key(invitee) {
            return Err(ModuleError::AlreadyExists("Invitee already attributed.".into()));
        }
        let referrer = self
            .code_owner
            .get(&code.trim().to_lowercase())
            .cloned()
            .ok_or_else(|| ModuleError::NotFound("Referral code not found.".into()))?;
        if referrer == invitee {
            return Err(ModuleError::InvalidInput("Self-referral is not allowed.".into()));
        }
        self.referred_by.insert(invitee.to_string(), referrer.clone());
        Ok(referrer)
    }

    pub fn record_conversion(&mut self, invitee: &str, purchase_amount: u128) -> Result<u128, ModuleError> {
        require_positive_u128(purchase_amount, "purchase_amount")?;
        let referrer = self
            .referred_by
            .get(invitee)
            .cloned()
            .ok_or_else(|| ModuleError::NotFound("Invitee has no referrer.".into()))?;
        let reward = purchase_amount.saturating_mul(u128::from(self.reward_bps)) / 10_000;
        if reward > self.budget_remaining {
            return Err(ModuleError::InsufficientBalance { available: self.budget_remaining, required: reward });
        }
        self.budget_remaining -= reward;
        *self.pending_rewards.entry(referrer).or_insert(0) += reward;
        Ok(reward)
    }

    pub fn claim_rewards(&mut self, account: &str) -> Result<u128, ModuleError> {
        let amount = self.pending_rewards.remove(account).unwrap_or(0);
        if amount == 0 {
            return Err(ModuleError::InvalidInput("No pending referral rewards.".into()));
        }
        *self.claimed_rewards.entry(account.to_string()).or_insert(0) += amount;
        Ok(amount)
    }

    pub fn pending_of(&self, account: &str) -> u128 { self.pending_rewards.get(account).copied().unwrap_or(0) }
    pub fn budget_remaining(&self) -> u128 { self.budget_remaining }
}

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec!["register_code".into(), "attribute_signup".into(), "record_conversion".into(), "claim_rewards".into()],
        params,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.action_names.len(), 4);
    }

    #[test]
    fn prevents_self_referral_tracks_budget_and_claims() {
        let mut ref_eng = ReferralEngine::new(1_000, 500).unwrap();
        ref_eng.register_code("alice", "ALICE10").unwrap();
        assert!(ref_eng.attribute_signup("alice", "alice10").is_err());
        assert_eq!(ref_eng.attribute_signup("bob", "alice10").unwrap(), "alice");
        assert!(ref_eng.attribute_signup("bob", "alice10").is_err());
        assert_eq!(ref_eng.record_conversion("bob", 1_000).unwrap(), 100);
        assert_eq!(ref_eng.budget_remaining(), 400);
        assert_eq!(ref_eng.pending_of("alice"), 100);
        assert_eq!(ref_eng.claim_rewards("alice").unwrap(), 100);
        assert!(ref_eng.claim_rewards("alice").is_err());
    }
}
