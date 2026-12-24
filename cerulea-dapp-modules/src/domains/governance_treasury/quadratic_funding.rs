use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "quadratic-funding",
    title: "Quadratic Funding",
    raw_category: "Funding & Grants",
    domain: DappDomain::GovernanceTreasury,
    division: None,
    blurb: "Crowd-matching rounds with sybil resistance hooks.",
    depends_on: &["treasury"],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Quadratic Funding"];

/// Builds the Blueprint fragment contributed by quadratic-funding.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

/// Computes quadratic funding matching shares proportional to `(sum(sqrt(c_i)))^2`.
pub fn allocate_matching_pool(contributions: &BTreeMap<String, Vec<u128>>, matching_pool: u128) -> BTreeMap<String, u128> {
    let mut scores: BTreeMap<String, f64> = BTreeMap::new();
    let mut total_score = 0.0_f64;
    for (proj, list) in contributions {
        let sqrt_sum: f64 = list.iter().map(|&c| (c as f64).sqrt()).sum();
        let score = sqrt_sum * sqrt_sum;
        scores.insert(proj.clone(), score);
        total_score += score;
    }
    if total_score == 0.0 { return BTreeMap::new(); }
    scores
        .into_iter()
        .map(|(proj, score)| (proj, ((matching_pool as f64) * (score / total_score)) as u128))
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
    fn rewards_broad_community_support_over_single_whale() {
        let contrib = BTreeMap::from([
            ("broad".into(), vec![25, 25, 25, 25]),
            ("whale".into(), vec![100]),
        ]);
        let alloc = allocate_matching_pool(&contrib, 1_000);
        assert!(alloc["broad"] > alloc["whale"]);
    }
}
