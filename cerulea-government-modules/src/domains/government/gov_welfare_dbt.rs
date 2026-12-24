use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "gov-welfare-dbt",
    title: "Direct Benefit Transfer Ledger",
    raw_category: "Government",
    domain: "government",
    division: None,
    blurb: "Direct Benefit Transfer Ledger for sovereign Government deployments.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

use std::collections::BTreeSet;
use crate::types::GovError;

/// Direct Benefit Transfer (DBT) engine preventing duplicate cycle payouts and overspend.
#[derive(Debug, Default)]
pub struct WelfareDbtEngine {
    pub budget: u128,
    pub disbursed: u128,
    eligible: BTreeSet<String>,
    paid_cycles: BTreeSet<(String, String)>,
}

impl WelfareDbtEngine {
    pub fn new(budget: u128) -> Self { Self { budget, disbursed: 0, eligible: BTreeSet::new(), paid_cycles: BTreeSet::new() } }
    pub fn enroll(&mut self, beneficiary: &str) { self.eligible.insert(beneficiary.to_string()); }

    pub fn transfer(&mut self, beneficiary: &str, cycle: &str, amount: u128) -> Result<(), GovError> {
        if !self.eligible.contains(beneficiary) { return Err(GovError::Unauthorized("Beneficiary not enrolled.".into())); }
        let key = (beneficiary.to_string(), cycle.to_string());
        if self.paid_cycles.contains(&key) { return Err(GovError::AlreadyExists("Already paid for this cycle.".into())); }
        let remaining = self.budget.saturating_sub(self.disbursed);
        if amount > remaining { return Err(GovError::InsufficientBudget { available: remaining, required: amount }); }
        self.paid_cycles.insert(key);
        self.disbursed += amount;
        Ok(())
    }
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
    fn enforces_dbt_eligibility_cycle_dedupe_and_budget() {
        let mut dbt = WelfareDbtEngine::new(1_000);
        assert!(dbt.transfer("c1", "2026-12", 500).is_err());
        dbt.enroll("c1");
        dbt.transfer("c1", "2026-12", 500).unwrap();
        assert!(dbt.transfer("c1", "2026-12", 500).is_err());
        assert!(dbt.transfer("c1", "2027-01", 600).is_err());
    }
}
