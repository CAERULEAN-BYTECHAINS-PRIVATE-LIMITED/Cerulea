use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "peg-controller",
    title: "Peg Controller",
    raw_category: "defi-finance",
    domain: DappDomain::DefiFinance,
    division: Some("dapps"),
    blurb: "Provides Peg Controller records for Stablecoin Issuer.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Peg Controller"];

/// Builds the Blueprint fragment contributed by peg-controller.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PegAction { ExpandSupply, ContractSupply, Hold }

/// Evaluates stablecoin peg deviation and emits bounded rebase/policy action.
pub fn evaluate_peg(target_price: u128, market_price: u128, band_bps: u16) -> PegAction {
    if target_price == 0 { return PegAction::Hold; }
    let band = target_price.saturating_mul(u128::from(band_bps)) / 10_000;
    if market_price > target_price.saturating_add(band) {
        PegAction::ExpandSupply
    } else if market_price < target_price.saturating_sub(band) {
        PegAction::ContractSupply
    } else {
        PegAction::Hold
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
    fn emits_peg_band_policy_actions() {
        assert_eq!(evaluate_peg(10_000, 10_050, 100), PegAction::Hold);
        assert_eq!(evaluate_peg(10_000, 10_200, 100), PegAction::ExpandSupply);
        assert_eq!(evaluate_peg(10_000, 9_800, 100), PegAction::ContractSupply);
    }
}
