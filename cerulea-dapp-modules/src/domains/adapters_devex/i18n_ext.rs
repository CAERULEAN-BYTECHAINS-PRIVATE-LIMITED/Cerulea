use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "i18n-ext",
    title: "Internationalization (i18n)",
    raw_category: "DevEx",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Translate UI copy and notification templates.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by i18n-ext.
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

/// Multi-locale translation catalogue returning explicit errors when keys are missing.
#[derive(Debug, Default)]
pub struct TranslationCatalog {
    entries: BTreeMap<(String, String), String>,
}

impl TranslationCatalog {
    pub fn set_entry(&mut self, locale: &str, key: &str, text: &str) -> Result<(), ModuleError> {
        require_non_empty(locale, "locale")?;
        require_non_empty(key, "key")?;
        require_non_empty(text, "text")?;
        self.entries.insert((locale.to_lowercase(), key.to_string()), text.to_string());
        Ok(())
    }

    pub fn translate(&self, locale: &str, key: &str) -> Result<&str, ModuleError> {
        self.entries
            .get(&(locale.to_lowercase(), key.to_string()))
            .map(|s| s.as_str())
            .ok_or_else(|| ModuleError::NotFound(format!("Missing translation '{key}' for locale '{locale}'.")))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::AdaptersDevex);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn resolves_exact_locale_key_and_rejects_missing() {
        let mut cat = TranslationCatalog::default();
        cat.set_entry("en", "home.title", "Welcome").unwrap();
        assert_eq!(cat.translate("EN", "home.title").unwrap(), "Welcome");
        assert!(cat.translate("fr", "home.title").is_err());
    }
}
