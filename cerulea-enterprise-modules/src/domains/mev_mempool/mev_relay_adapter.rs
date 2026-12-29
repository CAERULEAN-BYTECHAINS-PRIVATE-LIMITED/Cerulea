use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "mev-relay-adapter",
    title: "MEV Relay Adapter",
    raw_category: "MEV & Mempool",
    domain: "mev_mempool",
    division: None,
    blurb: "Connects to external MEV relays/builders.",
    depends_on: &["pbs-engine"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Mev Relay Adapter"];
pub const ACTIONS: &[&str] = &["submit_bid", "winner"];

pub const SLOT_BID_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "builder", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "slot", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "bid_value", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "block_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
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
pub struct SlotBid {
    pub builder: String,
    pub slot: u64,
    pub bid_value: u128,
    pub block_hash: String,
}

/// Slot auction engine accepting strictly higher bids and returning the winning builder.
pub struct MevRelayAdapter {
    winning_by_slot: BTreeMap<u64, SlotBid>,
}

impl MevRelayAdapter {
    pub fn new() -> Self {
        Self { winning_by_slot: BTreeMap::new() }
    }

    pub fn submit_bid(&mut self, builder: &str, slot: u64, bid_value: u128, block_hash: &str) -> Result<bool, EnterpriseError> {
        if builder.trim().is_empty() || block_hash.trim().is_empty() || bid_value == 0 {
            return Err(EnterpriseError::InvalidInput("invalid bid fields".into()));
        }
        if let Some(cur) = self.winning_by_slot.get(&slot) {
            if bid_value <= cur.bid_value {
                return Ok(false);
            }
        }
        self.winning_by_slot.insert(slot, SlotBid {
            builder: builder.to_string(),
            slot,
            bid_value,
            block_hash: block_hash.to_string(),
        });
        Ok(true)
    }

    pub fn winner(&self, slot: u64) -> Option<&SlotBid> {
        self.winning_by_slot.get(&slot)
    }
}

impl Default for MevRelayAdapter {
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
    fn selects_highest_bid_per_slot() {
        let mut eng = MevRelayAdapter::new();
        assert!(eng.submit_bid("b1", 10, 100, "0xh1").unwrap());
        assert!(!eng.submit_bid("b2", 10, 90, "0xh2").unwrap());
        assert!(eng.submit_bid("b3", 10, 150, "0xh3").unwrap());
        assert_eq!(eng.winner(10).unwrap().builder, "b3");
    }
}
