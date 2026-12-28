use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "rate-limit",
    title: "Rate Limit",
    raw_category: "compliance-safety",
    domain: DappDomain::ComplianceSecurityOps,
    division: None,
    blurb: "Per-user and per-route quotas and throttles.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["RateLimit"];

pub const ACTIONS: &[&str] = &["check"];

/// Builds the Blueprint fragment contributed by rate-limit.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

pub use super::handlers::RateLimiter;

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const RATE_LIMIT_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "key", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "windowSec", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "count", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "resetAt", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::ComplianceSecurityOps);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn enforces_fixed_window_rate_limit_and_reset() {
        let mut rl = RateLimiter::default();
        assert!(rl.check("user_1", 2, 10, 60));
        assert!(rl.check("user_1", 2, 20, 60));
        assert!(!rl.check("user_1", 2, 30, 60));
        assert!(rl.check("user_1", 2, 71, 60));
    }

    #[test]
    fn routes_storage_and_generates_sql_ddl() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "rec-1".into());
        row.insert("key".into(), "db-val".into());
        let (on_chain, local_db) = route_storage(RATE_LIMIT_SCHEMA, &row);
        assert!(on_chain.is_empty());
        assert!(sql_ddl("rate_limit", RATE_LIMIT_SCHEMA).contains("rate_limit"));
        assert!(!on_chain.contains_key("key"));
        assert_eq!(local_db.get("key").map(String::as_str), Some("db-val"));
    }
}
