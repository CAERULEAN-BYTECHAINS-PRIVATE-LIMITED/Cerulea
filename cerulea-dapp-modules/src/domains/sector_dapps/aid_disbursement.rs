use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "aid-disbursement",
    title: "Aid Disbursement",
    raw_category: "Government",
    domain: DappDomain::SectorDapps,
    division: Some("govt"),
    blurb: "Provides Aid Disbursement records for Benefits/Subsidy Disbursement Ledger.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Aid Disbursement"];

/// Builds the Blueprint fragment contributed by aid-disbursement.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use std::collections::BTreeSet;
use crate::types::ModuleError;
use crate::validator::{require_non_empty, require_positive_u128};

/// Targeted aid disbursement enforcing eligibility, duplicate blocking, and budget cap.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AidDisbursementEngine {
    pub budget: u128,
    pub disbursed: u128,
    eligible: BTreeSet<String>,
    paid: BTreeSet<String>,
}

impl AidDisbursementEngine {
    pub fn new(budget: u128) -> Self { Self { budget, disbursed: 0, eligible: BTreeSet::new(), paid: BTreeSet::new() } }

    pub fn approve_beneficiary(&mut self, id: &str) -> Result<(), ModuleError> {
        require_non_empty(id, "beneficiary_id")?;
        self.eligible.insert(id.to_string());
        Ok(())
    }

    pub fn disburse(&mut self, id: &str, amount: u128) -> Result<(), ModuleError> {
        require_positive_u128(amount, "amount")?;
        if !self.eligible.contains(id) { return Err(ModuleError::Unauthorized("Beneficiary not eligible.".into())); }
        if self.paid.contains(id) { return Err(ModuleError::AlreadyExists("Beneficiary already paid.".into())); }
        let remaining = self.budget.saturating_sub(self.disbursed);
        if amount > remaining { return Err(ModuleError::InsufficientBalance { available: remaining, required: amount }); }
        self.paid.insert(id.to_string());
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
        assert_eq!(frag.domain, DappDomain::SectorDapps);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn enforces_eligibility_budget_and_no_duplicates() {
        let mut aid = AidDisbursementEngine::new(500);
        assert!(aid.disburse("b1", 200).is_err());
        aid.approve_beneficiary("b1").unwrap();
        aid.disburse("b1", 300).unwrap();
        assert!(aid.disburse("b1", 100).is_err());
        aid.approve_beneficiary("b2").unwrap();
        assert!(aid.disburse("b2", 250).is_err());
    }
}
