use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "insurance-policy-ledger",
    title: "Insurance Policy Ledger",
    raw_category: "Insurance",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Full insurance policy lifecycle: issuance, endorsements, renewals, claims intake, TPA routing, and settlement with on-chain audit trail.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["InsurancePolicy", "InsuranceClaim"];

pub const ACTIONS: &[&str] = &[
    "issue_policy",
    "submit_claim",
    "settle_claim",
    "reject_claim",
    "get_policy",
    "anchor_record",
];

/// Represents one verifiable record anchored by insurance-policy-ledger.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for insurance-policy-ledger.
pub fn anchor_record(
    record_id: &str,
    actor: &str,
    status: &str,
    content_hash: &str,
) -> Result<ModuleRecord, ModuleError> {
    require_non_empty(record_id, "record_id")?;
    require_non_empty(actor, "actor")?;
    require_non_empty(status, "status")?;
    require_non_empty(content_hash, "content_hash")?;
    Ok(ModuleRecord {
        record_id: record_id.to_string(),
        actor: actor.to_string(),
        status: status.to_string(),
        content_hash: content_hash.to_string(),
    })
}

/// Builds the Blueprint fragment contributed by insurance-policy-ledger.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ClaimStatus {
    Submitted,
    Settled,
    Rejected,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InsurancePolicy {
    pub policy_id: String,
    pub holder_id: String,
    pub sum_insured: u128,
    pub claimed_total: u128,
    pub expires_at: u64,
    pub active: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InsuranceClaim {
    pub claim_id: String,
    pub policy_id: String,
    pub amount: u128,
    pub status: ClaimStatus,
}

/// Stateful insurance policy and claims settlement ledger enforcing coverage caps and expiry.
#[derive(Debug, Default)]
pub struct InsurancePolicyEngine {
    policies: BTreeMap<String, InsurancePolicy>,
    claims: BTreeMap<String, InsuranceClaim>,
}

impl InsurancePolicyEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn issue_policy(
        &mut self,
        policy_id: &str,
        holder_id: &str,
        sum_insured: u128,
        expires_at: u64,
    ) -> Result<InsurancePolicy, ModuleError> {
        require_non_empty(policy_id, "policy_id")?;
        require_non_empty(holder_id, "holder_id")?;
        require_positive_u128(sum_insured, "sum_insured")?;
        if self.policies.contains_key(policy_id) {
            return Err(ModuleError::AlreadyExists(format!("Policy '{policy_id}' already exists.")));
        }
        let policy = InsurancePolicy {
            policy_id: policy_id.to_string(),
            holder_id: holder_id.to_string(),
            sum_insured,
            claimed_total: 0,
            expires_at,
            active: true,
        };
        self.policies.insert(policy_id.to_string(), policy.clone());
        Ok(policy)
    }

    pub fn submit_claim(
        &mut self,
        claim_id: &str,
        policy_id: &str,
        amount: u128,
        now: u64,
    ) -> Result<InsuranceClaim, ModuleError> {
        require_non_empty(claim_id, "claim_id")?;
        require_positive_u128(amount, "amount")?;
        let policy = self
            .policies
            .get(policy_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Policy '{policy_id}' not found.")))?;
        if !policy.active || now > policy.expires_at {
            return Err(ModuleError::InvalidInput("Policy is inactive or expired.".into()));
        }
        if policy.claimed_total.saturating_add(amount) > policy.sum_insured {
            return Err(ModuleError::InvalidInput("Claim exceeds remaining sum insured.".into()));
        }
        if self.claims.contains_key(claim_id) {
            return Err(ModuleError::AlreadyExists(format!("Claim '{claim_id}' already exists.")));
        }
        let claim = InsuranceClaim {
            claim_id: claim_id.to_string(),
            policy_id: policy_id.to_string(),
            amount,
            status: ClaimStatus::Submitted,
        };
        self.claims.insert(claim_id.to_string(), claim.clone());
        Ok(claim)
    }

    pub fn settle_claim(&mut self, claim_id: &str) -> Result<(), ModuleError> {
        let claim = self
            .claims
            .get_mut(claim_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Claim '{claim_id}' not found.")))?;
        if claim.status != ClaimStatus::Submitted {
            return Err(ModuleError::InvalidInput("Only submitted claims can settle.".into()));
        }
        let policy = self
            .policies
            .get_mut(&claim.policy_id)
            .ok_or_else(|| ModuleError::NotFound("Policy not found.".into()))?;
        if policy.claimed_total.saturating_add(claim.amount) > policy.sum_insured {
            return Err(ModuleError::InvalidInput("Claim exceeds remaining sum insured.".into()));
        }
        policy.claimed_total = policy.claimed_total.saturating_add(claim.amount);
        claim.status = ClaimStatus::Settled;
        Ok(())
    }

    pub fn reject_claim(&mut self, claim_id: &str) -> Result<(), ModuleError> {
        let claim = self
            .claims
            .get_mut(claim_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Claim '{claim_id}' not found.")))?;
        if claim.status != ClaimStatus::Submitted {
            return Err(ModuleError::InvalidInput("Only submitted claims can be rejected.".into()));
        }
        claim.status = ClaimStatus::Rejected;
        Ok(())
    }

    pub fn get_policy(&self, policy_id: &str) -> Option<&InsurancePolicy> {
        self.policies.get(policy_id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment_and_anchors_record() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::SectorDapps);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
        assert!(frag.action_names.len() >= 2);

        let rec = anchor_record("rec_1", "actor_1", "active", "0xabc123").unwrap();
        assert_eq!(rec.record_id, "rec_1");
        assert!(anchor_record("", "actor_1", "active", "0xabc123").is_err());
    }

    #[test]
    fn engine_enforces_sum_insured_and_claim_settlement() {
        let mut engine = InsurancePolicyEngine::new();
        engine.issue_policy("pol-1", "holder-1", 10_000, 500).unwrap();
        engine.submit_claim("c1", "pol-1", 6_000, 100).unwrap();
        engine.settle_claim("c1").unwrap();
        assert!(engine.submit_claim("c2", "pol-1", 5_000, 101).is_err());
        engine.submit_claim("c3", "pol-1", 4_000, 102).unwrap();
        engine.reject_claim("c3").unwrap();
        assert_eq!(engine.get_policy("pol-1").unwrap().claimed_total, 6_000);
    }
}
