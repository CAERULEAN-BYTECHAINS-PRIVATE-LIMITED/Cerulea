use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "cms-pages-ext",
    title: "CMS: Pages & Content",
    raw_category: "Content & Media",
    domain: DappDomain::NftMedia,
    division: None,
    blurb: "Manage marketing/docs pages and content blocks.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by cms-pages-ext.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

pub use super::cms_pages::{CmsPage, CmsPagesEngine};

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
    fn reuses_cms_pages_engine() {
        let mut cms = CmsPagesEngine::default();
        cms.upsert_draft("docs", "Docs", "Guide").unwrap();
        cms.publish("docs").unwrap();
        assert!(cms.get_published("docs").is_some());
    }
}
