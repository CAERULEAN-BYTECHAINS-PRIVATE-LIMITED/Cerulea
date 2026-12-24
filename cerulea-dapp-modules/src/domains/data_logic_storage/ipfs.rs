use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "ipfs",
    title: "IPFS",
    raw_category: "Storage",
    domain: DappDomain::DataLogicStorage,
    division: Some("dapps"),
    blurb: "Provides Asset records for NFT Marketplace.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Asset"];

/// Builds the Blueprint fragment contributed by ipfs.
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
pub struct IpfsObject { pub cid: String, pub content_type: String, pub size_bytes: u64, pub pinned: bool }

/// IPFS content registry validating CID format, pin lifecycle, and storage accounting.
#[derive(Debug, Default)]
pub struct IpfsEngine {
    objects: BTreeMap<String, IpfsObject>,
}

impl IpfsEngine {
    pub fn put_pin(&mut self, cid: &str, content_type: &str, size_bytes: u64) -> Result<(), ModuleError> {
        require_non_empty(cid, "cid")?;
        if !cid.starts_with("Qm") && !cid.starts_with("bafy") {
            return Err(ModuleError::InvalidInput("CID must start with 'Qm' or 'bafy'.".into()));
        }
        require_non_empty(content_type, "content_type")?;
        if size_bytes == 0 { return Err(ModuleError::InvalidInput("size_bytes must be > 0.".into())); }
        self.objects.insert(cid.to_string(), IpfsObject { cid: cid.to_string(), content_type: content_type.to_string(), size_bytes, pinned: true });
        Ok(())
    }

    pub fn unpin(&mut self, cid: &str) -> Result<(), ModuleError> {
        let obj = self.objects.get_mut(cid).ok_or_else(|| ModuleError::NotFound("CID not found.".into()))?;
        obj.pinned = false;
        Ok(())
    }

    pub fn pinned_bytes(&self) -> u64 {
        self.objects.values().filter(|o| o.pinned).map(|o| o.size_bytes).sum()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::DataLogicStorage);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn validates_cids_and_tracks_pinned_bytes() {
        let mut ipfs = IpfsEngine::default();
        assert!(ipfs.put_pin("bad_cid", "text/plain", 10).is_err());
        ipfs.put_pin("bafytest1", "application/json", 120).unwrap();
        assert_eq!(ipfs.pinned_bytes(), 120);
        ipfs.unpin("bafytest1").unwrap();
        assert_eq!(ipfs.pinned_bytes(), 0);
    }
}
