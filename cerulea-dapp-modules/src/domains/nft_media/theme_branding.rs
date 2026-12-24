use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "theme-branding",
    title: "Theme and Branding",
    raw_category: "content-ui",
    domain: DappDomain::NftMedia,
    division: None,
    blurb: "Logos, colors, and components theming.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by theme-branding.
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

fn is_hex_color(s: &str) -> bool {
    s.starts_with('#') && (s.len() == 4 || s.len() == 7) && s[1..].chars().all(|c| c.is_ascii_hexdigit())
}

/// Theme token registry validating hex color values for brand palettes.
#[derive(Debug, Default)]
pub struct ThemeBrandingEngine {
    tokens: BTreeMap<String, String>,
}

impl ThemeBrandingEngine {
    pub fn set_color(&mut self, token: &str, hex: &str) -> Result<(), ModuleError> {
        require_non_empty(token, "token")?;
        if !is_hex_color(hex) { return Err(ModuleError::InvalidInput("Color must be #RGB or #RRGGBB hex.".into())); }
        self.tokens.insert(token.to_string(), hex.to_uppercase());
        Ok(())
    }

    pub fn color(&self, token: &str) -> Option<&str> { self.tokens.get(token).map(|s| s.as_str()) }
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
    fn validates_hex_color_tokens() {
        let mut theme = ThemeBrandingEngine::default();
        assert!(theme.set_color("primary", "blue").is_err());
        theme.set_color("primary", "#0052ff").unwrap();
        assert_eq!(theme.color("primary"), Some("#0052FF"));
    }
}
