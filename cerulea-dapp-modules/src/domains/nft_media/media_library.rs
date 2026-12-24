use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "media-library",
    title: "Media Library",
    raw_category: "content-ui",
    domain: DappDomain::NftMedia,
    division: None,
    blurb: "Upload and manage images, audio, and files.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by media-library.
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
pub struct MediaItem { pub id: String, pub mime: String, pub bytes: u64, pub url: String }

/// Media library catalog tracking MIME types, URLs, and total size.
#[derive(Debug, Default)]
pub struct MediaLibraryEngine {
    items: BTreeMap<String, MediaItem>,
}

impl MediaLibraryEngine {
    pub fn add(&mut self, id: &str, mime: &str, bytes: u64, url: &str) -> Result<(), ModuleError> {
        require_non_empty(id, "id")?;
        require_non_empty(mime, "mime")?;
        require_non_empty(url, "url")?;
        if bytes == 0 { return Err(ModuleError::InvalidInput("bytes must be > 0.".into())); }
        self.items.insert(id.to_string(), MediaItem { id: id.to_string(), mime: mime.to_string(), bytes, url: url.to_string() });
        Ok(())
    }

    pub fn remove(&mut self, id: &str) -> Result<(), ModuleError> {
        self.items.remove(id).map(|_| ()).ok_or_else(|| ModuleError::NotFound("Media item not found.".into()))
    }

    pub fn total_bytes(&self) -> u64 { self.items.values().map(|i| i.bytes).sum() }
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
    fn adds_tracks_and_removes_media_items() {
        let mut lib = MediaLibraryEngine::default();
        lib.add("m1", "image/webp", 4_096, "https://cdn.cerulea.io/m1.webp").unwrap();
        assert_eq!(lib.total_bytes(), 4_096);
        lib.remove("m1").unwrap();
        assert_eq!(lib.total_bytes(), 0);
    }
}
