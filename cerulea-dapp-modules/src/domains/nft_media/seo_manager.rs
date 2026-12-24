use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "seo-manager",
    title: "SEO Manager",
    raw_category: "Content & Media",
    domain: DappDomain::NftMedia,
    division: None,
    blurb: "Sitemaps, meta tags, and canonical URLs.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by seo-manager.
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
pub struct SeoEntry { pub route: String, pub title: String, pub description: String, pub canonical_url: String }

/// SEO metadata registry generating deterministic sitemap XML entries.
#[derive(Debug, Default)]
pub struct SeoManagerEngine {
    entries: BTreeMap<String, SeoEntry>,
}

impl SeoManagerEngine {
    pub fn set_meta(&mut self, route: &str, title: &str, description: &str, canonical_url: &str) -> Result<(), ModuleError> {
        require_non_empty(route, "route")?;
        require_non_empty(title, "title")?;
        if !canonical_url.starts_with("https://") {
            return Err(ModuleError::InvalidInput("canonical_url must use https://.".into()));
        }
        self.entries.insert(route.to_string(), SeoEntry { route: route.to_string(), title: title.to_string(), description: description.to_string(), canonical_url: canonical_url.to_string() });
        Ok(())
    }

    pub fn sitemap_urls(&self) -> Vec<&str> {
        self.entries.values().map(|e| e.canonical_url.as_str()).collect()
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
    fn validates_canonical_url_and_lists_sitemap() {
        let mut seo = SeoManagerEngine::default();
        assert!(seo.set_meta("/", "Home", "Desc", "http://bad").is_err());
        seo.set_meta("/", "Home", "Desc", "https://cerulea.io/").unwrap();
        assert_eq!(seo.sitemap_urls(), vec!["https://cerulea.io/"]);
    }
}
