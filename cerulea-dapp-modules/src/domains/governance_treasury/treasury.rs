use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "treasury",
    title: "Treasury",
    raw_category: "governance-treasury",
    domain: DappDomain::GovernanceTreasury,
    division: None,
    blurb: "Budgets, ledgers, and payouts for the protocol.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["TreasuryTx"];

pub const ACTIONS: &[&str] = &["deposit", "payout"];

/// Builds the Blueprint fragment contributed by treasury.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

pub use super::handlers::TreasuryLedger;

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const TREASURY_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "type", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "token", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "amount", field_type: "decimal", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "to", field_type: "string", storage: FieldStorage::OnChain, required: false, unique: false, private: false },
    FieldSchema { name: "from", field_type: "string", storage: FieldStorage::OnChain, required: false, unique: false, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "ts", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::GovernanceTreasury);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn enforces_treasury_reserves_on_payout() {
        let mut t = TreasuryLedger::default();
        t.deposit("USDC", 1_000).unwrap();
        assert_eq!(t.payout("USDC", 400).unwrap(), 600);
        assert!(t.payout("USDC", 700).is_err());
    }

    #[test]
    fn routes_storage_and_generates_sql_ddl() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "rec-1".into());
        row.insert("to".into(), "onchain-val".into());
        row.insert("type".into(), "db-val".into());
        let (on_chain, local_db) = route_storage(TREASURY_SCHEMA, &row);
        assert_eq!(on_chain.get("to").map(String::as_str), Some("onchain-val"));
        assert_eq!(local_db.get("to").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert!(sql_ddl("treasury", TREASURY_SCHEMA).contains("DEFAULT 'stored_on_chain'"));
        assert!(!on_chain.contains_key("type"));
        assert_eq!(local_db.get("type").map(String::as_str), Some("db-val"));
    }
}
