use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "indexer-sink",
    title: "Indexer Sink",
    raw_category: "Observability & Ops",
    domain: "observability_ops",
    division: None,
    blurb: "Streams chain events/blocks to a searchable store.",
    depends_on: &["rpc"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Indexer Sink"];
pub const ACTIONS: &[&str] = &["ingest", "since_height", "last_height", "count"];

pub const INDEXED_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "height", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "key", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "payload_hash", field_type: "hash", storage: FieldStorage::Database, required: true, unique: true, private: true },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct IndexedRecord {
    pub height: u64,
    pub key: String,
    pub payload_hash: String,
}

/// Append-only height-ordered index engine supporting cursor scans and lookup.
pub struct IndexerSinkEngine {
    last_height: u64,
    records: Vec<IndexedRecord>,
}

impl IndexerSinkEngine {
    pub fn new() -> Self {
        Self { last_height: 0, records: Vec::new() }
    }

    pub fn ingest(&mut self, height: u64, key: &str, payload_hash: &str) -> Result<(), EnterpriseError> {
        if key.trim().is_empty() || payload_hash.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("key and payload_hash are required".into()));
        }
        if height < self.last_height {
            return Err(EnterpriseError::Restricted("height cannot regress".into()));
        }
        self.last_height = height;
        self.records.push(IndexedRecord { height, key: key.to_string(), payload_hash: payload_hash.to_string() });
        Ok(())
    }

    pub fn since_height(&self, min_height: u64) -> Vec<&IndexedRecord> {
        self.records.iter().filter(|r| r.height >= min_height).collect()
    }

    pub fn last_height(&self) -> u64 { self.last_height }
    pub fn count(&self) -> usize { self.records.len() }
}

impl Default for IndexerSinkEngine {
    fn default() -> Self { Self::new() }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn ingests_ordered_records_and_queries_since_height() {
        let mut idx = IndexerSinkEngine::new();
        idx.ingest(10, "tx_1", "0xh1").unwrap();
        idx.ingest(12, "tx_2", "0xh2").unwrap();
        assert!(matches!(idx.ingest(11, "tx_bad", "0xh3"), Err(EnterpriseError::Restricted(_))));
        assert_eq!(idx.since_height(11).len(), 1);
    }
}
