use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "voting",
    title: "On-chain Voting",
    raw_category: "governance-treasury",
    domain: DappDomain::GovernanceTreasury,
    division: None,
    blurb: "Token or membership voting with quorum and delays.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["Voting"];

pub const ACTIONS: &[&str] = &["cast", "tally"];

/// Builds the Blueprint fragment contributed by voting.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

pub use super::handlers::{GovernanceBallot, VoteChoice};

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const VOTING_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "data", field_type: "json", storage: FieldStorage::Database, required: true, unique: false, private: false },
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
    fn tallies_weighted_votes_with_quorum_and_blocks_duplicates() {
        let mut ballot = GovernanceBallot::default();
        ballot.cast("p1", "alice", VoteChoice::For, 60).unwrap();
        assert!(ballot.cast("p1", "alice", VoteChoice::Against, 10).is_err());
        ballot.cast("p1", "bob", VoteChoice::Against, 30).unwrap();
        let (f, a, _ab, passed) = ballot.tally("p1", 50);
        assert_eq!((f, a, passed), (60, 30, true));
    }

    #[test]
    fn routes_storage_and_generates_sql_ddl() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "rec-1".into());
        row.insert("data".into(), "db-val".into());
        let (on_chain, local_db) = route_storage(VOTING_SCHEMA, &row);
        assert!(on_chain.is_empty());
        assert!(sql_ddl("voting_voting", VOTING_SCHEMA).contains("voting_voting"));
        assert!(!on_chain.contains_key("data"));
        assert_eq!(local_db.get("data").map(String::as_str), Some("db-val"));
    }
}
