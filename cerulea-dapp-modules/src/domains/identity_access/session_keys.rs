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

pub const ACTIONS: &[&str] = &["authorize"];

/// Builds the Blueprint fragment contributed by session-keys.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

pub use super::handlers::SessionKey;

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

/// Canonical `SessionKeys` schema matching Step 3 Data Schema.
pub const SESSION_KEYS_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "ownerId", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "referenceKey", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "defaultTtlMins", field_type: "integer", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "scopes", field_type: "json", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "maxActivePerUser", field_type: "integer", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "subjectId", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "attestationHash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "expiresAt", field_type: "datetime", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "createdAt", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "updatedAt", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

pub const SESSION_KEYS_EVENT_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "recordId", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "actorId", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "action", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "details", field_type: "json", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "recordedAt", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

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

    #[test]
    fn routes_attestation_hash_on_chain_with_db_marker_only() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "sk-1".into());
        row.insert("attestationHash".into(), "0xdeadbeef".into());
        row.insert("subjectId".into(), "user-1".into());
        let (on_chain, local_db) = route_storage(SESSION_KEYS_SCHEMA, &row);
        assert_eq!(on_chain.get("attestationHash").map(String::as_str), Some("0xdeadbeef"));
        assert!(!on_chain.contains_key("subjectId"));
        assert_eq!(local_db.get("attestationHash").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert!(sql_ddl("session_keys", SESSION_KEYS_SCHEMA).contains("DEFAULT 'stored_on_chain'"));
    }
}
