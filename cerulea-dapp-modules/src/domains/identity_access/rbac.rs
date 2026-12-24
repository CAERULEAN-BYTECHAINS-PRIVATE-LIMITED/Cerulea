use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "rbac",
    title: "Role-Based Access Control",
    raw_category: "identity-access",
    domain: DappDomain::IdentityAccess,
    division: None,
    blurb: "Roles and permissions for routes, actions, and data.",
    depends_on: &["wallet-auth"],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["Rbac"];

/// Builds the Blueprint fragment contributed by rbac.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

pub use super::handlers::RbacState;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::IdentityAccess);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn checks_assigned_role_permissions() {
        let mut rbac = RbacState::default();
        rbac.define_role("moderator", &["flag", "mute"]).unwrap();
        rbac.assign_role("bob", "moderator").unwrap();
        assert!(rbac.check("bob", "flag"));
        assert!(!rbac.check("bob", "delete_org"));
        assert!(rbac.assign_role("bob", "missing_role").is_err());
    }
}
