use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "i18n",
    title: "Internationalization",
    raw_category: "content-ui",
    domain: DappDomain::NftMedia,
    division: None,
    blurb: "Translate UI and content for multiple locales.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by i18n.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

#[derive(Debug, Default)]
pub struct TranslationCatalog {
    entries: BTreeMap<(String, String), String>,
}

impl TranslationCatalog {
    pub fn set_entry(&mut self, locale: &str, key: &str, text: &str) -> Result<(), ModuleError> {
        if locale.trim().is_empty() || key.trim().is_empty() {
            return Err(ModuleError::InvalidInput("locale and key are required.".into()));
        }
        self.entries
            .insert((locale.to_ascii_lowercase(), key.to_string()), text.to_string());
        Ok(())
    }

    pub fn translate(&self, locale: &str, key: &str) -> Result<&str, ModuleError> {
        self.entries
            .get(&(locale.to_ascii_lowercase(), key.to_string()))
            .map(|s| s.as_str())
            .ok_or_else(|| ModuleError::NotFound(format!("missing translation for {locale}:{key}.")))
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
    fn translates_registered_locale_keys() {
        let mut cat = TranslationCatalog::default();
        cat.set_entry("hi", "nav.home", "Home").unwrap();
        assert_eq!(cat.translate("hi", "nav.home").unwrap(), "Home");
        assert!(cat.translate("fr", "nav.home").is_err());
    }
}
