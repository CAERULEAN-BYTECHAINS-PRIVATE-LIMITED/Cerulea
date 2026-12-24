use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "media-transcode",
    title: "Media Transcoding",
    raw_category: "Content & Media",
    domain: DappDomain::NftMedia,
    division: None,
    blurb: "Optimize images/video and generate variants.",
    depends_on: &["asset-storage"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by media-transcode.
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
pub struct TranscodeProfile { pub name: String, pub width: u32, pub height: u32, pub format: String }

/// Validates and registers image/video transcode variant profiles.
#[derive(Debug, Default)]
pub struct MediaTranscodeEngine {
    profiles: BTreeMap<String, TranscodeProfile>,
}

impl MediaTranscodeEngine {
    pub fn add_profile(&mut self, name: &str, width: u32, height: u32, format: &str) -> Result<(), ModuleError> {
        require_non_empty(name, "name")?;
        require_non_empty(format, "format")?;
        if width == 0 || height == 0 { return Err(ModuleError::InvalidInput("Dimensions must be > 0.".into())); }
        self.profiles.insert(name.to_string(), TranscodeProfile { name: name.to_string(), width, height, format: format.to_lowercase() });
        Ok(())
    }

    pub fn profile(&self, name: &str) -> Option<&TranscodeProfile> { self.profiles.get(name) }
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
    fn registers_valid_transcode_profiles() {
        let mut t = MediaTranscodeEngine::default();
        assert!(t.add_profile("bad", 0, 100, "webp").is_err());
        t.add_profile("thumb", 320, 320, "WEBP").unwrap();
        assert_eq!(t.profile("thumb").unwrap().format, "webp");
    }
}
