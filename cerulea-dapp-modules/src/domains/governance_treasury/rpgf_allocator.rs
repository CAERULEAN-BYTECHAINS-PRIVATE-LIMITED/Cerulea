use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "rpgf-allocator",
    title: "Retroactive Public Goods Funding",
    raw_category: "Funding & Grants",
    domain: DappDomain::GovernanceTreasury,
    division: None,
    blurb: "Score-driven allocations for past impact.",
    depends_on: &["treasury"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by rpgf-allocator.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

/// Retroactive Public Goods Funding allocator distributing pool proportionally by impact score.
pub fn allocate_rpgf(scores: &BTreeMap<String, u128>, pool: u128) -> BTreeMap<String, u128> {
    let total: u128 = scores.values().copied().sum();
    if total == 0 { return BTreeMap::new(); }
    scores
        .iter()
        .map(|(proj, &score)| (proj.clone(), pool.saturating_mul(score) / total))
        .collect()
}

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
    fn distributes_pool_proportionally_by_impact_score() {
        let scores = BTreeMap::from([("p1".into(), 75), ("p2".into(), 25)]);
        let alloc = allocate_rpgf(&scores, 1_000);
        assert_eq!((alloc["p1"], alloc["p2"]), (750, 250));
    }
}
