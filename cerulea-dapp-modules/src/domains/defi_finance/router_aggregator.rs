use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "router-aggregator",
    title: "Router Aggregator",
    raw_category: "defi-finance",
    domain: DappDomain::DefiFinance,
    division: Some("dapps"),
    blurb: "Provides RouteQuote records for DeFi DEX (AMM).",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["RouteQuote"];

/// Builds the Blueprint fragment contributed by router-aggregator.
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SwapQuote { pub venue: String, pub amount_out: u128, pub gas_cost: u128 }

/// Selects the route maximizing net output (`amount_out - gas_cost`).
pub fn select_best_swap_route(quotes: &[SwapQuote]) -> Result<&SwapQuote, ModuleError> {
    quotes
        .iter()
        .max_by_key(|q| q.amount_out.saturating_sub(q.gas_cost))
        .ok_or_else(|| ModuleError::NotFound("No swap routes available.".into()))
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
    fn picks_route_with_best_net_output() {
        let quotes = vec![
            SwapQuote { venue: "v1".into(), amount_out: 1_000, gas_cost: 80 },
            SwapQuote { venue: "v2".into(), amount_out: 980, gas_cost: 20 },
        ];
        assert_eq!(select_best_swap_route(&quotes).unwrap().venue, "v2");
    }
}
