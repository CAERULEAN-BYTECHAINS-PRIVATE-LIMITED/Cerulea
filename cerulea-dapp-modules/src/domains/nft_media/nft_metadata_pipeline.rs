use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "nft-metadata-pipeline",
    title: "NFT Metadata Pipeline",
    raw_category: "nft-and-media",
    domain: DappDomain::NftMedia,
    division: None,
    blurb: "Image processing, JSON metadata, and upload.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by nft-metadata-pipeline.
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NftMetadata {
    pub token_id: String,
    pub name: String,
    pub image_uri: String,
    pub attributes: BTreeMap<String, String>,
}

/// Validates and stores ERC-721/1155 metadata records.
#[derive(Debug, Default)]
pub struct MetadataPipelineEngine {
    records: BTreeMap<String, NftMetadata>,
}

impl MetadataPipelineEngine {
    pub fn publish(&mut self, token_id: &str, name: &str, image_uri: &str, attributes: BTreeMap<String, String>) -> Result<(), ModuleError> {
        require_non_empty(token_id, "token_id")?;
        require_non_empty(name, "name")?;
        if !image_uri.starts_with("ipfs://") && !image_uri.starts_with("https://") {
            return Err(ModuleError::InvalidInput("image_uri must start with ipfs:// or https://.".into()));
        }
        self.records.insert(token_id.to_string(), NftMetadata { token_id: token_id.to_string(), name: name.to_string(), image_uri: image_uri.to_string(), attributes });
        Ok(())
    }

    pub fn get(&self, token_id: &str) -> Option<&NftMetadata> { self.records.get(token_id) }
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
    fn validates_metadata_uri_and_stores_attributes() {
        let mut p = MetadataPipelineEngine::default();
        assert!(p.publish("1", "Art", "http://bad", BTreeMap::new()).is_err());
        p.publish("1", "Art #1", "ipfs://bafyimg", BTreeMap::from([("bg".into(), "blue".into())])).unwrap();
        assert_eq!(p.get("1").unwrap().name, "Art #1");
    }
}
