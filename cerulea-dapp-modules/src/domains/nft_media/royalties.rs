use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "royalties",
    title: "Royalty Standard",
    raw_category: "nft-and-media",
    domain: DappDomain::NftMedia,
    division: None,
    blurb: "EIP-2981 royalties for creators.",
    depends_on: &["erc721"],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["RoyaltyConfig"];

/// Builds the Blueprint fragment contributed by royalties.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

pub use super::handlers::calculate_royalty;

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
    fn calculates_eip2981_royalty_and_rejects_invalid_bps() {
        assert_eq!(calculate_royalty(10_000, 750).unwrap(), 750);
        assert!(calculate_royalty(10_000, 10_001).is_err());
    }
}
