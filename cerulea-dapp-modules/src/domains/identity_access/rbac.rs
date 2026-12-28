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

pub const ACTIONS: &[&str] = &["define_role", "assign_role", "check"];

/// Builds the Blueprint fragment contributed by rbac.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

pub use super::handlers::RbacState;

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

/// Canonical `Rbac` schema matching Step 3 Data Schema (`data` policy anchored on-chain).
pub const RBAC_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "data", field_type: "json", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
];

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

    #[test]
    fn routes_rbac_policy_on_chain_with_marker_in_db() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "r-1".into());
        row.insert("data".into(), "{\"role\":\"admin\"}".into());
        let (on_chain, local_db) = route_storage(RBAC_SCHEMA, &row);
        assert!(on_chain.contains_key("data"));
        assert!(!on_chain.contains_key("id"));
        assert_eq!(local_db.get("data").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert!(sql_ddl("rbac_policy", RBAC_SCHEMA).contains("DEFAULT 'stored_on_chain'"));
    }
}
