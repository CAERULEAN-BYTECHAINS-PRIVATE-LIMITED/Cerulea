use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "collateral-repo",
    title: "Collateral Repo",
    raw_category: "defi-finance",
    domain: DappDomain::DefiFinance,
    division: Some("shared"),
    blurb: "Provides Collateral Repo records for Collateral, Repo & Margin Chain.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Collateral Repo"];

/// Builds the Blueprint fragment contributed by collateral-repo.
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
pub struct RepoAgreement {
    pub id: String,
    pub borrower: String,
    pub collateral_amount: u128,
    pub principal: u128,
    pub repurchase_price: u128,
    pub maturity_at: u64,
    pub settled: bool,
}

/// Collateralized repo engine supporting open, repurchase, and default seizure.
#[derive(Debug, Default)]
pub struct CollateralRepoEngine {
    repos: BTreeMap<String, RepoAgreement>,
}

impl CollateralRepoEngine {
    pub fn open(&mut self, id: &str, borrower: &str, collateral: u128, principal: u128, rate_bps: u16, maturity_at: u64) -> Result<u128, ModuleError> {
        require_positive_u128(collateral, "collateral")?;
        require_positive_u128(principal, "principal")?;
        let fee = principal.saturating_mul(u128::from(rate_bps)) / 10_000;
        let repurchase = principal.saturating_add(fee);
        self.repos.insert(id.to_string(), RepoAgreement { id: id.to_string(), borrower: borrower.to_string(), collateral_amount: collateral, principal, repurchase_price: repurchase, maturity_at, settled: false });
        Ok(repurchase)
    }

    pub fn repurchase(&mut self, id: &str, payment: u128) -> Result<u128, ModuleError> {
        let r = self.repos.get_mut(id).ok_or_else(|| ModuleError::NotFound("Repo not found.".into()))?;
        if r.settled { return Err(ModuleError::AlreadyExists("Repo already settled.".into())); }
        if payment < r.repurchase_price { return Err(ModuleError::InsufficientBalance { available: payment, required: r.repurchase_price }); }
        r.settled = true;
        Ok(r.collateral_amount)
    }

    pub fn seize_default(&mut self, id: &str, now: u64) -> Result<u128, ModuleError> {
        let r = self.repos.get_mut(id).ok_or_else(|| ModuleError::NotFound("Repo not found.".into()))?;
        if r.settled { return Err(ModuleError::AlreadyExists("Repo already settled.".into())); }
        if now <= r.maturity_at { return Err(ModuleError::InvalidInput("Repo has not matured.".into())); }
        r.settled = true;
        Ok(r.collateral_amount)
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
    fn opens_repurchases_and_seizes_on_default() {
        let mut eng = CollateralRepoEngine::default();
        assert_eq!(eng.open("r1", "alice", 200, 100, 500, 100).unwrap(), 105);
        assert!(eng.repurchase("r1", 100).is_err());
        assert_eq!(eng.repurchase("r1", 105).unwrap(), 200);

        eng.open("r2", "bob", 300, 100, 500, 50).unwrap();
        assert!(eng.seize_default("r2", 40).is_err());
        assert_eq!(eng.seize_default("r2", 51).unwrap(), 300);
    }
}
