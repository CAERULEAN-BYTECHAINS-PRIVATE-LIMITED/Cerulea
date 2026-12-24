use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "token-vesting",
    title: "Token Vesting",
    raw_category: "tokens-assets",
    domain: DappDomain::TokensAssets,
    division: None,
    blurb: "Linear and cliff schedules for token grants.",
    depends_on: &["erc20"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VestingGrant {
    pub grant_id: String,
    pub beneficiary: String,
    pub total: u128,
    pub claimed: u128,
    pub start_at: u64,
    pub cliff_at: u64,
    pub end_at: u64,
    pub revocable: bool,
    pub revoked_at: Option<u64>,
    pub returned_on_revoke: u128,
}

impl VestingGrant {
    pub fn vested_at(&self, now: u64) -> u128 {
        let effective = self.revoked_at.map(|r| now.min(r)).unwrap_or(now);
        if effective < self.cliff_at {
            return 0;
        }
        if effective >= self.end_at || self.end_at <= self.start_at {
            return self.total;
        }
        let elapsed = u128::from(effective - self.start_at);
        let duration = u128::from(self.end_at - self.start_at);
        self.total.saturating_mul(elapsed) / duration
    }

    pub fn claimable_at(&self, now: u64) -> u128 {
        self.vested_at(now).saturating_sub(self.claimed)
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum VestingEvent {
    GrantCreated { grant_id: String, beneficiary: String, total: u128 },
    Claimed { grant_id: String, beneficiary: String, amount: u128 },
    Revoked { grant_id: String, returned_amount: u128 },
}

/// Production-grade Token Vesting engine managing multiple cliff + linear grants,
/// partial claims, beneficiary RBAC, revocable grant clawbacks, and event logs.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TokenVestingEngine {
    admin: String,
    grants: BTreeMap<String, VestingGrant>,
    events: Vec<VestingEvent>,
}

impl TokenVestingEngine {
    pub fn new(admin: &str) -> Result<Self, ModuleError> {
        require_non_empty(admin, "admin")?;
        Ok(Self { admin: admin.to_string(), grants: BTreeMap::new(), events: Vec::new() })
    }

    #[allow(clippy::too_many_arguments)]
    pub fn create_grant(
        &mut self,
        caller: &str,
        grant_id: &str,
        beneficiary: &str,
        total: u128,
        start_at: u64,
        cliff_at: u64,
        end_at: u64,
        revocable: bool,
    ) -> Result<(), ModuleError> {
        if caller != self.admin { return Err(ModuleError::Unauthorized("Admin only.".into())); }
        require_non_empty(grant_id, "grant_id")?;
        require_non_empty(beneficiary, "beneficiary")?;
        require_positive_u128(total, "total")?;
        if cliff_at < start_at || end_at <= cliff_at {
            return Err(ModuleError::InvalidInput("Require start_at <= cliff_at < end_at.".into()));
        }
        if self.grants.contains_key(grant_id) {
            return Err(ModuleError::AlreadyExists("Grant already exists.".into()));
        }
        self.grants.insert(grant_id.to_string(), VestingGrant {
            grant_id: grant_id.to_string(),
            beneficiary: beneficiary.to_string(),
            total,
            claimed: 0,
            start_at,
            cliff_at,
            end_at,
            revocable,
            revoked_at: None,
            returned_on_revoke: 0,
        });
        self.events.push(VestingEvent::GrantCreated { grant_id: grant_id.to_string(), beneficiary: beneficiary.to_string(), total });
        Ok(())
    }

    pub fn claim(&mut self, caller: &str, grant_id: &str, now: u64) -> Result<u128, ModuleError> {
        let grant = self.grants.get_mut(grant_id).ok_or_else(|| ModuleError::NotFound("Grant not found.".into()))?;
        if caller != grant.beneficiary {
            return Err(ModuleError::Unauthorized("Only beneficiary can claim.".into()));
        }
        let amount = grant.claimable_at(now);
        if amount == 0 {
            return Err(ModuleError::InvalidInput("No tokens available to claim.".into()));
        }
        grant.claimed = grant.claimed.saturating_add(amount);
        self.events.push(VestingEvent::Claimed { grant_id: grant_id.to_string(), beneficiary: grant.beneficiary.clone(), amount });
        Ok(amount)
    }

    pub fn revoke(&mut self, caller: &str, grant_id: &str, now: u64) -> Result<u128, ModuleError> {
        if caller != self.admin { return Err(ModuleError::Unauthorized("Admin only.".into())); }
        let grant = self.grants.get_mut(grant_id).ok_or_else(|| ModuleError::NotFound("Grant not found.".into()))?;
        if !grant.revocable { return Err(ModuleError::Unauthorized("Grant is not revocable.".into())); }
        if grant.revoked_at.is_some() { return Err(ModuleError::AlreadyExists("Grant already revoked.".into())); }
        let vested = grant.vested_at(now);
        let unvested = grant.total.saturating_sub(vested);
        grant.revoked_at = Some(now);
        grant.returned_on_revoke = unvested;
        self.events.push(VestingEvent::Revoked { grant_id: grant_id.to_string(), returned_amount: unvested });
        Ok(unvested)
    }

    pub fn grant(&self, grant_id: &str) -> Option<&VestingGrant> {
        self.grants.get(grant_id)
    }

    pub fn events(&self) -> &[VestingEvent] { &self.events }
}

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec!["create_grant".into(), "claim".into(), "revoke".into()],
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
        assert_eq!(frag.action_names.len(), 3);
    }

    #[test]
    fn cliff_linear_claims_and_revocation_clawback_work() {
        let mut eng = TokenVestingEngine::new("admin").unwrap();
        eng.create_grant("admin", "g1", "alice", 1_000, 0, 250, 1_000, true).unwrap();
        assert!(eng.claim("alice", "g1", 100).is_err());
        assert!(eng.claim("bob", "g1", 500).is_err());
        assert_eq!(eng.claim("alice", "g1", 500).unwrap(), 500);
        // Revoke at t=600 -> 600 vested, 400 clawed back, 100 still claimable by alice
        assert_eq!(eng.revoke("admin", "g1", 600).unwrap(), 400);
        assert_eq!(eng.claim("alice", "g1", 1_000).unwrap(), 100);
        assert!(eng.claim("alice", "g1", 1_200).is_err());
    }
}
