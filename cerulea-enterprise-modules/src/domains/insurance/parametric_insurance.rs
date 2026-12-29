use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "parametric-insurance",
    title: "Parametric Insurance",
    raw_category: "Insurance",
    domain: "insurance",
    division: None,
    blurb: "Trigger-based payouts keyed to oracle events.",
    depends_on: &["fees", "stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Parametric Insurance"];
pub const ACTIONS: &[&str] = &["bind_policy", "evaluate_trigger", "pool_reserves"];

pub const POLICY_CONTRACT_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "policy_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "holder", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "trigger_threshold", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "payout_amount", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "paid_out", field_type: "boolean", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PolicyContract {
    pub policy_id: String,
    pub holder: String,
    pub trigger_threshold: i128,
    pub payout_amount: u128,
    pub paid_out: bool,
}

/// Parametric insurance pool evaluating objective trigger thresholds for automatic payouts.
pub struct ParametricInsuranceEngine {
    underwriter: String,
    pool_reserves: u128,
    policies: BTreeMap<String, PolicyContract>,
}

impl ParametricInsuranceEngine {
    pub fn new(underwriter: &str, pool_reserves: u128) -> Result<Self, EnterpriseError> {
        if underwriter.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("underwriter is required".into()));
        }
        Ok(Self { underwriter: underwriter.to_string(), pool_reserves, policies: BTreeMap::new() })
    }

    pub fn bind_policy(&mut self, caller: &str, policy_id: &str, holder: &str, trigger_threshold: i128, payout_amount: u128, premium: u128) -> Result<(), EnterpriseError> {
        if caller != self.underwriter {
            return Err(EnterpriseError::Unauthorized("only underwriter can bind policies".into()));
        }
        if payout_amount == 0 || self.policies.contains_key(policy_id) {
            return Err(EnterpriseError::InvalidInput("invalid or duplicate policy".into()));
        }
        self.pool_reserves = self.pool_reserves.saturating_add(premium);
        self.policies.insert(policy_id.to_string(), PolicyContract {
            policy_id: policy_id.to_string(),
            holder: holder.to_string(),
            trigger_threshold,
            payout_amount,
            paid_out: false,
        });
        Ok(())
    }

    pub fn evaluate_trigger(&mut self, policy_id: &str, observed_value: i128) -> Result<Option<u128>, EnterpriseError> {
        let payout = {
            let p = self.policies.get(policy_id).ok_or_else(|| EnterpriseError::NotFound(policy_id.into()))?;
            if p.paid_out {
                return Err(EnterpriseError::AlreadyExists("policy already settled".into()));
            }
            if observed_value < p.trigger_threshold {
                return Ok(None);
            }
            p.payout_amount
        };
        if self.pool_reserves < payout {
            return Err(EnterpriseError::InsufficientFunds { available: self.pool_reserves as i128, required: payout as i128 });
        }
        self.pool_reserves -= payout;
        self.policies.get_mut(policy_id).unwrap().paid_out = true;
        Ok(Some(payout))
    }

    pub fn pool_reserves(&self) -> u128 { self.pool_reserves }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn pays_out_when_trigger_threshold_crossed() {
        let mut pool = ParametricInsuranceEngine::new("uw", 1_000).unwrap();
        pool.bind_policy("uw", "p1", "farm_1", 100, 600, 100).unwrap();
        assert_eq!(pool.evaluate_trigger("p1", 80).unwrap(), None);
        assert_eq!(pool.evaluate_trigger("p1", 120).unwrap(), Some(600));
        assert_eq!(pool.pool_reserves(), 500);
    }
}
