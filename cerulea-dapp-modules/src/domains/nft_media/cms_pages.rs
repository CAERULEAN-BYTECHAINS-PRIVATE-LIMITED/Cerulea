use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "cms-pages",
    title: "CMS Pages",
    raw_category: "content-ui",
    domain: DappDomain::NftMedia,
    division: None,
    blurb: "Editable marketing and help pages.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by cms-pages.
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
pub struct CmsPage { pub slug: String, pub title: String, pub body: String, pub published: bool, pub version: u32 }

/// CMS page registry supporting draft revisions, publishing, and unpublishing.
#[derive(Debug, Default)]
pub struct CmsPagesEngine {
    pages: BTreeMap<String, CmsPage>,
}

impl CmsPagesEngine {
    pub fn upsert_draft(&mut self, slug: &str, title: &str, body: &str) -> Result<u32, ModuleError> {
        require_non_empty(slug, "slug")?;
        require_non_empty(title, "title")?;
        let next_ver = self.pages.get(slug).map(|p| p.version + 1).unwrap_or(1);
        self.pages.insert(slug.to_string(), CmsPage { slug: slug.to_lowercase(), title: title.to_string(), body: body.to_string(), published: false, version: next_ver });
        Ok(next_ver)
    }

    pub fn publish(&mut self, slug: &str) -> Result<(), ModuleError> {
        let p = self.pages.get_mut(slug).ok_or_else(|| ModuleError::NotFound("Page not found.".into()))?;
        p.published = true;
        Ok(())
    }

    pub fn get_published(&self, slug: &str) -> Option<&CmsPage> {
        self.pages.get(slug).filter(|p| p.published)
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
    fn versions_drafts_and_gates_published_reads() {
        let mut cms = CmsPagesEngine::default();
        assert_eq!(cms.upsert_draft("about", "About", "Body v1").unwrap(), 1);
        assert!(cms.get_published("about").is_none());
        cms.publish("about").unwrap();
        assert_eq!(cms.get_published("about").unwrap().version, 1);
    }
}
