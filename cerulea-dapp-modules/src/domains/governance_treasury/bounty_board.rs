use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "bounty-board",
    title: "Bounty Board",
    raw_category: "Coordination & Work",
    domain: DappDomain::GovernanceTreasury,
    division: None,
    blurb: "Create tasks with escrowed rewards and reviews.",
    depends_on: &["escrow-settlement"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by bounty-board.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use crate::types::ModuleError;
use crate::validator::{require_non_empty, require_positive_u128};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BountyStatus { Open, Claimed, Paid, Cancelled }

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Bounty {
    pub id: String,
    pub creator: String,
    pub reward: u128,
    pub claimant: Option<String>,
    pub status: BountyStatus,
}

/// Escrowed bounty board managing open -> claimed -> paid/cancelled transitions.
#[derive(Debug, Default)]
pub struct BountyBoardEngine {
    bounties: BTreeMap<String, Bounty>,
}

impl BountyBoardEngine {
    pub fn create(&mut self, creator: &str, id: &str, reward: u128) -> Result<(), ModuleError> {
        require_non_empty(creator, "creator")?;
        require_non_empty(id, "id")?;
        require_positive_u128(reward, "reward")?;
        if self.bounties.contains_key(id) { return Err(ModuleError::AlreadyExists("Bounty exists.".into())); }
        self.bounties.insert(id.to_string(), Bounty { id: id.to_string(), creator: creator.to_string(), reward, claimant: None, status: BountyStatus::Open });
        Ok(())
    }

    pub fn claim(&mut self, hunter: &str, id: &str) -> Result<(), ModuleError> {
        require_non_empty(hunter, "hunter")?;
        let b = self.bounties.get_mut(id).ok_or_else(|| ModuleError::NotFound("Bounty not found.".into()))?;
        if b.status != BountyStatus::Open { return Err(ModuleError::InvalidInput("Bounty not open.".into())); }
        b.claimant = Some(hunter.to_string());
        b.status = BountyStatus::Claimed;
        Ok(())
    }

    pub fn approve_payout(&mut self, caller: &str, id: &str) -> Result<u128, ModuleError> {
        let b = self.bounties.get_mut(id).ok_or_else(|| ModuleError::NotFound("Bounty not found.".into()))?;
        if b.creator != caller { return Err(ModuleError::Unauthorized("Only creator can approve.".into())); }
        if b.status != BountyStatus::Claimed { return Err(ModuleError::InvalidInput("Bounty not claimed.".into())); }
        b.status = BountyStatus::Paid;
        Ok(b.reward)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::GovernanceTreasury);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn creates_claims_and_pays_bounty_with_creator_auth() {
        let mut bb = BountyBoardEngine::default();
        bb.create("org", "b1", 500).unwrap();
        bb.claim("dev", "b1").unwrap();
        assert!(bb.approve_payout("dev", "b1").is_err());
        assert_eq!(bb.approve_payout("org", "b1").unwrap(), 500);
        assert!(bb.approve_payout("org", "b1").is_err());
    }
}
