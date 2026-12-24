use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "nft-reveal-randomization",
    title: "NFT Reveal and Randomization",
    raw_category: "nft-and-media",
    domain: DappDomain::NftMedia,
    division: None,
    blurb: "Delayed reveal with provable randomness.",
    depends_on: &["erc721"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by nft-reveal-randomization.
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

/// Delayed NFT reveal engine mapping token ids with a single immutable random offset.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NftRevealEngine {
    pub total_supply: u64,
    pub revealed_offset: Option<u64>,
}

impl NftRevealEngine {
    pub fn new(total_supply: u64) -> Result<Self, ModuleError> {
        if total_supply == 0 { return Err(ModuleError::InvalidInput("total_supply must be > 0.".into())); }
        Ok(Self { total_supply, revealed_offset: None })
    }

    pub fn reveal(&mut self, random_word: u64) -> Result<u64, ModuleError> {
        if self.revealed_offset.is_some() { return Err(ModuleError::AlreadyExists("Collection already revealed.".into())); }
        let offset = random_word % self.total_supply;
        self.revealed_offset = Some(offset);
        Ok(offset)
    }

    pub fn metadata_index(&self, token_id: u64) -> Result<u64, ModuleError> {
        let offset = self.revealed_offset.ok_or_else(|| ModuleError::InvalidInput("Collection not revealed yet.".into()))?;
        Ok((token_id + offset) % self.total_supply)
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
    fn reveals_once_and_maps_token_ids() {
        let mut r = NftRevealEngine::new(100).unwrap();
        assert!(r.metadata_index(1).is_err());
        assert_eq!(r.reveal(123).unwrap(), 23);
        assert!(r.reveal(456).is_err());
        assert_eq!(r.metadata_index(10).unwrap(), 33);
    }
}
