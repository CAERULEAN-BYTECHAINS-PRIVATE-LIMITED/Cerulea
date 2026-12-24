use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "dynamic-nft",
    title: "Dynamic NFT",
    raw_category: "nft-and-media",
    domain: DappDomain::NftMedia,
    division: None,
    blurb: "On-chain updates to traits or media.",
    depends_on: &["erc721"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by dynamic-nft.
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
use crate::validator::require_non_empty;

/// Dynamic NFT trait state tracking monotonic revision updates per token.
#[derive(Debug, Default)]
pub struct DynamicNftEngine {
    traits: BTreeMap<String, (u64, BTreeMap<String, String>)>,
}

impl DynamicNftEngine {
    pub fn update_trait(&mut self, token_id: &str, key: &str, value: &str) -> Result<u64, ModuleError> {
        require_non_empty(token_id, "token_id")?;
        require_non_empty(key, "key")?;
        let entry = self.traits.entry(token_id.to_string()).or_insert_with(|| (0, BTreeMap::new()));
        entry.0 += 1;
        entry.1.insert(key.to_string(), value.to_string());
        Ok(entry.0)
    }

    pub fn get_trait(&self, token_id: &str, key: &str) -> Option<&str> {
        self.traits.get(token_id).and_then(|(_, map)| map.get(key)).map(|s| s.as_str())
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
    }

    #[test]
    fn updates_traits_and_increments_revision() {
        let mut dyn_nft = DynamicNftEngine::default();
        assert_eq!(dyn_nft.update_trait("1", "level", "1").unwrap(), 1);
        assert_eq!(dyn_nft.update_trait("1", "level", "2").unwrap(), 2);
        assert_eq!(dyn_nft.get_trait("1", "level"), Some("2"));
    }
}
