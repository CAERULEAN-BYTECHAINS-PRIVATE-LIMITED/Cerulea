use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "subgraph-indexer",
    title: "Subgraph Indexer",
    raw_category: "data-logic",
    domain: DappDomain::DataLogicStorage,
    division: None,
    blurb: "Index contract events into queryable views.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by subgraph-indexer.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use crate::types::ModuleError;
use crate::validator::require_non_empty;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct IndexedEvent { pub block_number: u64, pub event_name: String, pub payload: String }

/// Block-ordered event indexer supporting reorg rollback by block height.
#[derive(Debug, Default)]
pub struct SubgraphIndexerEngine {
    synced_block: u64,
    events: Vec<IndexedEvent>,
}

impl SubgraphIndexerEngine {
    pub fn index_event(&mut self, block_number: u64, event_name: &str, payload: &str) -> Result<(), ModuleError> {
        require_non_empty(event_name, "event_name")?;
        if block_number < self.synced_block {
            return Err(ModuleError::InvalidInput("Block number below synced height; call reorg_to first.".into()));
        }
        self.synced_block = block_number;
        self.events.push(IndexedEvent { block_number, event_name: event_name.to_string(), payload: payload.to_string() });
        Ok(())
    }

    pub fn reorg_to(&mut self, safe_block: u64) {
        self.events.retain(|e| e.block_number <= safe_block);
        self.synced_block = safe_block;
    }

    pub fn query(&self, event_name: &str) -> Vec<&IndexedEvent> {
        self.events.iter().filter(|e| e.event_name == event_name).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::DataLogicStorage);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn indexes_events_and_rolls_back_on_reorg() {
        let mut idx = SubgraphIndexerEngine::default();
        idx.index_event(10, "Transfer", "a->b").unwrap();
        idx.index_event(12, "Transfer", "b->c").unwrap();
        assert!(idx.index_event(11, "Transfer", "stale").is_err());
        idx.reorg_to(10);
        assert_eq!(idx.query("Transfer").len(), 1);
    }
}
