use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "notifications-center-ui",
    title: "Notifications Center UI",
    raw_category: "UI Kits",
    domain: DappDomain::NftMedia,
    division: None,
    blurb: "In-app inbox with filters, read states, and toasts.",
    depends_on: &["notifications"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by notifications-center-ui.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

pub use crate::domains::comms_engagement::notifications::{NotificationChannel, NotificationEngine};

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
    fn feeds_notifications_center_unread_count() {
        let mut eng = NotificationEngine::new();
        eng.send("alice", NotificationChannel::InApp, "Mint", "Complete", 10, None).unwrap();
        assert_eq!(eng.unread_count("alice"), 1);
    }
}
