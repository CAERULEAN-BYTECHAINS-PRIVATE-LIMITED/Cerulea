use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "nft-rarity-engine",
    title: "NFT Rarity Engine",
    raw_category: "nft-and-media",
    domain: DappDomain::NftMedia,
    division: None,
    blurb: "Trait frequencies and rarity scoring.",
    depends_on: &["nft-metadata-pipeline"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by nft-rarity-engine.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

/// Computes statistical trait rarity scores (higher score = rarer token).
pub fn score_collection_rarity(tokens: &[(String, Vec<(String, String)>)]) -> BTreeMap<String, f64> {
    let total = tokens.len() as f64;
    if total == 0.0 { return BTreeMap::new(); }
    let mut freq: BTreeMap<(String, String), usize> = BTreeMap::new();
    for (_, traits) in tokens {
        for pair in traits {
            *freq.entry(pair.clone()).or_insert(0) += 1;
        }
    }
    let mut scores = BTreeMap::new();
    for (id, traits) in tokens {
        let score: f64 = traits.iter().map(|pair| total / (freq[pair] as f64)).sum();
        scores.insert(id.clone(), score);
    }
    scores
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
    fn assigns_higher_score_to_rarer_traits() {
        let tokens = vec![
            ("common1".into(), vec![("bg".into(), "gray".into())]),
            ("common2".into(), vec![("bg".into(), "gray".into())]),
            ("rare".into(), vec![("bg".into(), "gold".into())]),
        ];
        let scores = score_collection_rarity(&tokens);
        assert!(scores["rare"] > scores["common1"]);
    }
}
