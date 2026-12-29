use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "traceability-ledger",
    title: "Traceability Ledger",
    raw_category: "Supply Chain",
    domain: "supply_chain",
    division: None,
    blurb: "Batch lineage and custody events across a supply network.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Traceability Ledger"];
pub const ACTIONS: &[&str] = &["record_event", "trail"];

pub const TRACE_EVENT_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "actor", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "action", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "location", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "timestamp", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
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
pub struct TraceEvent {
    pub actor: String,
    pub action: String,
    pub location: String,
    pub timestamp: u64,
}

/// Append-only custody and event traceability ledger per lot or shipment.
pub struct TraceabilityLedger {
    histories: BTreeMap<String, Vec<TraceEvent>>,
}

impl TraceabilityLedger {
    pub fn new() -> Self {
        Self { histories: BTreeMap::new() }
    }

    pub fn record_event(&mut self, lot_id: &str, actor: &str, action: &str, location: &str, timestamp: u64) -> Result<usize, EnterpriseError> {
        if lot_id.trim().is_empty() || actor.trim().is_empty() || action.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("lot_id, actor, and action required".into()));
        }
        let log = self.histories.entry(lot_id.to_string()).or_default();
        log.push(TraceEvent { actor: actor.to_string(), action: action.to_string(), location: location.to_string(), timestamp });
        Ok(log.len())
    }

    pub fn trail(&self, lot_id: &str) -> &[TraceEvent] {
        self.histories.get(lot_id).map(|v| v.as_slice()).unwrap_or(&[])
    }
}

impl Default for TraceabilityLedger {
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
    fn records_ordered_custody_trail() {
        let mut eng = TraceabilityLedger::new();
        eng.record_event("lot_1", "factory", "packed", "IN", 10).unwrap();
        eng.record_event("lot_1", "port", "cleared", "SG", 20).unwrap();
        assert_eq!(eng.trail("lot_1").len(), 2);
    }
}
