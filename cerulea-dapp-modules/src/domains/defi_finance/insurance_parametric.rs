use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "insurance-parametric",
    title: "Insurance Parametric",
    raw_category: "defi-finance",
    domain: DappDomain::DefiFinance,
    division: Some("dapps"),
    blurb: "Provides Insurance Parametric records for Insurance Mutual.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Insurance Parametric"];

/// Builds the Blueprint fragment contributed by insurance-parametric.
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
use crate::validator::require_positive_u128;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParametricPolicy {
    pub id: String,
    pub trigger_threshold: i128,
    pub payout: u128,
    pub paid: bool,
}

/// Parametric insurance engine triggering automatic payouts on oracle threshold breach.
#[derive(Debug, Default)]
pub struct ParametricInsuranceEngine {
    pool_balance: u128,
    policies: BTreeMap<String, ParametricPolicy>,
}

impl ParametricInsuranceEngine {
    pub fn fund_pool(&mut self, amount: u128) -> Result<(), ModuleError> {
        require_positive_u128(amount, "amount")?;
        self.pool_balance = self.pool_balance.saturating_add(amount);
        Ok(())
    }

    pub fn issue_policy(&mut self, id: &str, premium: u128, trigger_threshold: i128, payout: u128) -> Result<(), ModuleError> {
        require_positive_u128(premium, "premium")?;
        require_positive_u128(payout, "payout")?;
        self.pool_balance = self.pool_balance.saturating_add(premium);
        self.policies.insert(id.to_string(), ParametricPolicy { id: id.to_string(), trigger_threshold, payout, paid: false });
        Ok(())
    }

    pub fn trigger(&mut self, id: &str, observed_value: i128) -> Result<u128, ModuleError> {
        let p = self.policies.get_mut(id).ok_or_else(|| ModuleError::NotFound("Policy not found.".into()))?;
        if p.paid { return Err(ModuleError::AlreadyExists("Policy already paid.".into())); }
        if observed_value < p.trigger_threshold {
            return Err(ModuleError::InvalidInput("Trigger threshold not met.".into()));
        }
        if self.pool_balance < p.payout {
            return Err(ModuleError::InsufficientBalance { available: self.pool_balance, required: p.payout });
        }
        p.paid = true;
        self.pool_balance -= p.payout;
        Ok(p.payout)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::DefiFinance);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn triggers_payout_once_on_threshold_breach() {
        let mut ins = ParametricInsuranceEngine::default();
        ins.fund_pool(500).unwrap();
        ins.issue_policy("pol1", 50, 100, 400).unwrap();
        assert!(ins.trigger("pol1", 80).is_err());
        assert_eq!(ins.trigger("pol1", 120).unwrap(), 400);
        assert!(ins.trigger("pol1", 150).is_err());
    }
}
