use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};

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
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub const ACTIONS: &[&str] = &[
    "register_token",
    "recompute_rarity",
    "get_rank",
    "top_tokens",
    "trait_frequencies",
];

/// Builds the Blueprint fragment contributed by nft-rarity-engine.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

/// Fixed-point scale (1_000_000 = 1.000000) for deterministic integer rarity scores.
pub const RARITY_SCALE: u128 = 1_000_000;

/// Computes deterministic fixed-point statistical trait rarity scores (higher score = rarer token).
pub fn score_collection_rarity(tokens: &[(String, Vec<(String, String)>)]) -> BTreeMap<String, u128> {
    let total = tokens.len() as u128;
    if total == 0 {
        return BTreeMap::new();
    }
    let mut freq: BTreeMap<(String, String), u128> = BTreeMap::new();
    for (_, traits) in tokens {
        for pair in traits {
            *freq.entry(pair.clone()).or_insert(0) += 1;
        }
    }
    let mut scores = BTreeMap::new();
    for (id, traits) in tokens {
        let score: u128 = traits
            .iter()
            .map(|pair| total.saturating_mul(RARITY_SCALE) / freq[pair])
            .fold(0u128, u128::saturating_add);
        scores.insert(id.clone(), score);
    }
    scores
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RarityEntry {
    pub token_id: String,
    pub score: u128,
    pub rank: usize,
}

/// Stateful NFT rarity engine indexing token traits, frequencies, scores, and collection ranks.
#[derive(Debug, Default)]
pub struct NftRarityEngine {
    tokens: BTreeMap<String, Vec<(String, String)>>,
    frequencies: BTreeMap<(String, String), u128>,
    rankings: BTreeMap<String, RarityEntry>,
}

impl NftRarityEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn register_token(
        &mut self,
        token_id: &str,
        traits: Vec<(String, String)>,
    ) -> Result<(), ModuleError> {
        let token_id = token_id.trim();
        if token_id.is_empty() {
            return Err(ModuleError::InvalidInput("Token id is required.".into()));
        }
        let normalized: Vec<(String, String)> = traits
            .into_iter()
            .map(|(k, v)| (k.trim().to_ascii_lowercase(), v.trim().to_ascii_lowercase()))
            .filter(|(k, v)| !k.is_empty() && !v.is_empty())
            .collect();
        self.tokens.insert(token_id.to_string(), normalized);
        Ok(())
    }

    pub fn recompute_rarity(&mut self) -> Vec<RarityEntry> {
        self.frequencies.clear();
        self.rankings.clear();
        let total = self.tokens.len() as u128;
        if total == 0 {
            return Vec::new();
        }
        for traits in self.tokens.values() {
            for pair in traits {
                *self.frequencies.entry(pair.clone()).or_insert(0) += 1;
            }
        }
        let mut entries: Vec<RarityEntry> = self
            .tokens
            .iter()
            .map(|(id, traits)| {
                let score = traits
                    .iter()
                    .map(|pair| total.saturating_mul(RARITY_SCALE) / self.frequencies[pair])
                    .fold(0u128, u128::saturating_add);
                RarityEntry {
                    token_id: id.clone(),
                    score,
                    rank: 0,
                }
            })
            .collect();
        entries.sort_by(|a, b| b.score.cmp(&a.score).then_with(|| a.token_id.cmp(&b.token_id)));
        for (idx, entry) in entries.iter_mut().enumerate() {
            entry.rank = idx + 1;
            self.rankings.insert(entry.token_id.clone(), entry.clone());
        }
        entries
    }

    pub fn get_rank(&self, token_id: &str) -> Option<&RarityEntry> {
        self.rankings.get(token_id)
    }

    pub fn top_tokens(&self, limit: usize) -> Vec<&RarityEntry> {
        let mut list: Vec<&RarityEntry> = self.rankings.values().collect();
        list.sort_by_key(|e| e.rank);
        if limit > 0 {
            list.truncate(limit);
        }
        list
    }

    pub fn trait_frequencies(&self) -> &BTreeMap<(String, String), u128> {
        &self.frequencies
    }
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
        assert!(!frag.action_names.is_empty());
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

    #[test]
    fn engine_ranks_tokens_and_tracks_trait_frequencies() {
        let mut engine = NftRarityEngine::new();
        engine.register_token("1", vec![("BG".into(), "Gray".into())]).unwrap();
        engine.register_token("2", vec![("BG".into(), "Gray".into())]).unwrap();
        engine.register_token("3", vec![("BG".into(), "Gold".into())]).unwrap();
        let ranked = engine.recompute_rarity();
        assert_eq!(ranked[0].token_id, "3");
        assert_eq!(ranked[0].rank, 1);
        assert_eq!(engine.get_rank("3").unwrap().rank, 1);
        assert_eq!(engine.top_tokens(2).len(), 2);
        assert_eq!(engine.trait_frequencies().get(&("bg".into(), "gray".into())).copied(), Some(2));
    }
}
