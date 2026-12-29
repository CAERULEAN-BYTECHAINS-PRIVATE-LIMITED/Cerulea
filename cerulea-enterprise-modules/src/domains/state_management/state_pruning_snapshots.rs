use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "state-pruning-snapshots",
    title: "State Pruning & Snapshots",
    raw_category: "state-management",
    domain: "state_management",
    division: None,
    blurb: "Control historic state retention and periodic snapshots.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];
pub const ACTIONS: &[&str] = &["record", "latest", "count"];

pub const SNAPSHOT_META_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "height", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "state_root", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "size_bytes", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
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
pub struct SnapshotMeta {
    pub height: u64,
    pub state_root: String,
    pub size_bytes: u64,
}

/// Manages height-indexed snapshots with retention pruning and latest-restore lookup.
pub struct StatePruningSnapshotsEngine {
    keep_last: usize,
    snapshots: BTreeMap<u64, SnapshotMeta>,
}

impl StatePruningSnapshotsEngine {
    pub fn new(keep_last: usize) -> Result<Self, EnterpriseError> {
        if keep_last == 0 {
            return Err(EnterpriseError::InvalidInput("keep_last must be positive".into()));
        }
        Ok(Self { keep_last, snapshots: BTreeMap::new() })
    }

    pub fn record(&mut self, height: u64, state_root: &str, size_bytes: u64) -> Result<Vec<u64>, EnterpriseError> {
        if state_root.trim().is_empty() || size_bytes == 0 {
            return Err(EnterpriseError::InvalidInput("state_root and positive size required".into()));
        }
        if self.snapshots.contains_key(&height) {
            return Err(EnterpriseError::AlreadyExists(format!("snapshot {height} exists")));
        }
        self.snapshots.insert(height, SnapshotMeta { height, state_root: state_root.to_string(), size_bytes });
        let mut pruned = Vec::new();
        while self.snapshots.len() > self.keep_last {
            if let Some((&oldest, _)) = self.snapshots.iter().next() {
                self.snapshots.remove(&oldest);
                pruned.push(oldest);
            }
        }
        Ok(pruned)
    }

    pub fn latest(&self) -> Option<&SnapshotMeta> {
        self.snapshots.values().next_back()
    }

    pub fn count(&self) -> usize { self.snapshots.len() }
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
    fn retains_latest_snapshots_and_prunes_oldest() {
        let mut eng = StatePruningSnapshotsEngine::new(2).unwrap();
        assert!(eng.record(10, "0xr1", 100).unwrap().is_empty());
        assert!(eng.record(20, "0xr2", 120).unwrap().is_empty());
        assert_eq!(eng.record(30, "0xr3", 130).unwrap(), vec![10]);
        assert_eq!(eng.latest().unwrap().height, 30);
    }
}
