use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "explorer-widgets",
    title: "Explorer Widgets (UI)",
    raw_category: "UI Kits",
    domain: DappDomain::NftMedia,
    division: None,
    blurb: "Embeddable lists for blocks, txs, addresses, and logs.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by explorer-widgets.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ExplorerWidgetKind { Blocks, Transactions, Addresses, Logs }

/// Embeddable Explorer widget specification builder.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExplorerWidgetSpec {
    pub kind: ExplorerWidgetKind,
    pub page_size: usize,
    pub deployment_id: Option<String>,
}

impl ExplorerWidgetSpec {
    pub fn bounded_page_size(&self) -> usize { self.page_size.clamp(1, 100) }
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
    fn clamps_widget_page_size_safely() {
        let w = ExplorerWidgetSpec { kind: ExplorerWidgetKind::Blocks, page_size: 500, deployment_id: None };
        assert_eq!(w.bounded_page_size(), 100);
    }
}
