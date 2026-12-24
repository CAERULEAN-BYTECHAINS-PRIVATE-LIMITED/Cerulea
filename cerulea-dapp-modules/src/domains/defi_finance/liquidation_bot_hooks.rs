use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "liquidation-bot-hooks",
    title: "Liquidation Bot Hooks",
    raw_category: "defi-finance",
    domain: DappDomain::DefiFinance,
    division: Some("dapps"),
    blurb: "Provides Liquidation Bot Hooks records for Lending & Borrowing.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Liquidation Bot Hooks"];

/// Builds the Blueprint fragment contributed by liquidation-bot-hooks.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

/// Evaluates liquidation bonus payout given debt covered and bonus bps.
pub fn compute_liquidation_seize(debt_covered: u128, bonus_bps: u16, collateral_price: u128) -> u128 {
    if collateral_price == 0 { return 0; }
    let value_with_bonus = debt_covered.saturating_mul(10_000 + u128::from(bonus_bps)) / 10_000;
    value_with_bonus / collateral_price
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
    fn computes_collateral_seize_with_bonus() {
        assert_eq!(compute_liquidation_seize(1_000, 500, 10), 105);
        assert_eq!(compute_liquidation_seize(1_000, 500, 0), 0);
    }
}
