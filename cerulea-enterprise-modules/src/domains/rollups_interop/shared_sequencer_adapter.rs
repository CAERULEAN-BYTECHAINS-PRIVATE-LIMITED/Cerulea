use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "shared-sequencer-adapter",
    title: "Shared Sequencer Adapter",
    raw_category: "Rollups & Interop",
    domain: "rollups_interop",
    division: None,
    blurb: "Connects to a neutral shared sequencing layer.",
    depends_on: &["rollup-sequencer"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Shared Sequencer Adapter"];
pub const ACTIONS: &[&str] = &["enqueue", "seal", "sealed_count"];

pub const SEALED_BATCH_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "batch_id", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "commitment", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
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
pub struct SealedBatch {
    pub batch_id: u64,
    pub item_hashes: Vec<String>,
    pub commitment: u64,
}

/// Sequenced batch engine accumulating item hashes up to max_batch_size and sealing commitments.
pub struct SharedSequencerAdapter {
    max_batch_size: usize,
    pending: Vec<String>,
    sealed: BTreeMap<u64, SealedBatch>,
    next_batch_id: u64,
}

impl SharedSequencerAdapter {
    pub fn new(max_batch_size: usize) -> Result<Self, EnterpriseError> {
        if max_batch_size == 0 {
            return Err(EnterpriseError::InvalidInput("max_batch_size must be positive".into()));
        }
        Ok(Self { max_batch_size, pending: Vec::new(), sealed: BTreeMap::new(), next_batch_id: 1 })
    }

    pub fn enqueue(&mut self, item_hash: &str) -> Result<usize, EnterpriseError> {
        if item_hash.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("item_hash is required".into()));
        }
        if self.pending.len() >= self.max_batch_size {
            return Err(EnterpriseError::Restricted("batch capacity reached; seal first".into()));
        }
        self.pending.push(item_hash.to_string());
        Ok(self.pending.len())
    }

    pub fn seal(&mut self) -> Result<SealedBatch, EnterpriseError> {
        if self.pending.is_empty() {
            return Err(EnterpriseError::Restricted("cannot seal empty batch".into()));
        }
        let mut buf = Vec::new();
        for item in &self.pending {
            buf.extend_from_slice(item.as_bytes());
            buf.push(0);
        }
        let h = crate::crypto::sha256_u64(&buf);
        let id = self.next_batch_id;
        self.next_batch_id += 1;
        let batch = SealedBatch { batch_id: id, item_hashes: std::mem::take(&mut self.pending), commitment: h };
        self.sealed.insert(id, batch.clone());
        Ok(batch)
    }

    pub fn sealed_count(&self) -> usize { self.sealed.len() }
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
    fn enqueues_enforces_cap_and_seals_batches() {
        let mut eng = SharedSequencerAdapter::new(2).unwrap();
        eng.enqueue("0x1").unwrap();
        eng.enqueue("0x2").unwrap();
        assert!(matches!(eng.enqueue("0x3"), Err(EnterpriseError::Restricted(_))));
        let b = eng.seal().unwrap();
        assert_eq!(b.batch_id, 1);
        assert_eq!(b.item_hashes.len(), 2);
        assert_eq!(eng.sealed_count(), 1);
    }
}
