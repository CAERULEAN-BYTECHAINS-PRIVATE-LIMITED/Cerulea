use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "staking-dashboard-ui",
    title: "Staking Dashboard UI",
    raw_category: "UI Kits",
    domain: DappDomain::NftMedia,
    division: None,
    blurb: "Delegation flows, validator tables, and rewards views.",
    depends_on: &["staking"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by staking-dashboard-ui.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

/// Aggregated validator row rendered by the Staking Dashboard UI.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StakingRow { pub validator: String, pub delegated: u128, pub commission_bps: u16, pub active: bool }

pub fn summarize_staking(rows: &[StakingRow]) -> (usize, u128) {
    let active_count = rows.iter().filter(|r| r.active).count();
    let total_delegated: u128 = rows.iter().map(|r| r.delegated).sum();
    (active_count, total_delegated)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::NftMedia);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn summarizes_active_validators_and_total_delegated() {
        let rows = vec![
            StakingRow { validator: "v1".into(), delegated: 1_000, commission_bps: 500, active: true },
            StakingRow { validator: "v2".into(), delegated: 500, commission_bps: 300, active: false },
        ];
        assert_eq!(summarize_staking(&rows), (1, 1_500));
    }
}
