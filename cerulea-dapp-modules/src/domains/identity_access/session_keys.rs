use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "session-keys",
    title: "Session Keys",
    raw_category: "identity-access",
    domain: DappDomain::IdentityAccess,
    division: None,
    blurb: "Scoped, time-limited keys for safer frequent actions.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by session-keys.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

pub use super::handlers::SessionKey;

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::IdentityAccess);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn enforces_scope_expiry_and_spend_limit() {
        let mut key = SessionKey {
            scopes: BTreeSet::from(["swap".to_string()]),
            spend_limit: 100,
            spent: 0,
            expires_at: 500,
            revoked: false,
        };
        assert_eq!(key.authorize("swap", 40, 100).unwrap(), 60);
        assert!(key.authorize("transfer", 10, 100).is_err());
        assert!(key.authorize("swap", 70, 100).is_err());
        assert!(key.authorize("swap", 10, 600).is_err());
    }
}
