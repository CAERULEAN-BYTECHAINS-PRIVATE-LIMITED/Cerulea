use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "treasury",
    title: "Treasury",
    raw_category: "governance-treasury",
    domain: DappDomain::GovernanceTreasury,
    division: None,
    blurb: "Budgets, ledgers, and payouts for the protocol.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["TreasuryTx"];

/// Builds the Blueprint fragment contributed by treasury.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

pub use super::handlers::TreasuryLedger;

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
    fn enforces_treasury_reserves_on_payout() {
        let mut t = TreasuryLedger::default();
        t.deposit("USDC", 1_000).unwrap();
        assert_eq!(t.payout("USDC", 400).unwrap(), 600);
        assert!(t.payout("USDC", 700).is_err());
    }
}
