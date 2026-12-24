use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "perps-lite",
    title: "Perpetuals (Lite)",
    raw_category: "defi-finance",
    domain: DappDomain::DefiFinance,
    division: None,
    blurb: "Basic perpetual futures with capped risk.",
    depends_on: &["oracles", "treasury"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by perps-lite.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

pub use super::perps_engine::{open_position, PerpPosition};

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
    fn caps_lite_perp_leverage_and_computes_short_pnl() {
        let short = open_position(false, 2, 100, 100, 5).unwrap();
        assert_eq!(short.unrealized_pnl(90), 20);
    }
}
