use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, GovError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "civil-registry",
    title: "Civil Registry",
    raw_category: "Identity & Registry",
    domain: "identity_registry",
    division: Some("govt"),
    blurb: "Verifiable civil records with access logs.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Civil Registry"];
pub const ACTIONS: &[&str] = &["record_civil_event", "get_civil_event", "log_access", "list_by_kind"];

pub const CIVIL_EVENT_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "event_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "event_kind", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "record_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "verified_by", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "citizen_name", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: true },
    FieldSchema { name: "national_id", field_type: "string", storage: FieldStorage::Database, required: true, unique: true, private: true },
    FieldSchema { name: "supporting_docs", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: true },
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
pub struct CivilEvent {
    pub event_id: String,
    pub event_kind: String,
    pub record_hash: String,
    pub verified_by: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AccessLogEntry {
    pub event_id: String,
    pub accessor: String,
    pub purpose: String,
    pub accessed_at: u64,
}

/// Sovereign civil registry recording birth/marriage/vital event commitments with access logs.
#[derive(Debug, Default)]
pub struct CivilRegistry {
    events: BTreeMap<String, CivilEvent>,
    access_logs: Vec<AccessLogEntry>,
}

impl CivilRegistry {
    pub fn record(&mut self, event_id: &str, event_kind: &str, record_hash: &str, verified_by: &str) -> Result<(), GovError> {
        if event_id.trim().is_empty() || event_kind.trim().is_empty() || record_hash.trim().is_empty() || verified_by.trim().is_empty() {
            return Err(GovError::InvalidInput("event_id, event_kind, record_hash, and verified_by required.".into()));
        }
        if self.events.contains_key(event_id) {
            return Err(GovError::AlreadyExists("Civil event already recorded.".into()));
        }
        self.events.insert(
            event_id.to_string(),
            CivilEvent {
                event_id: event_id.to_string(),
                event_kind: event_kind.to_string(),
                record_hash: record_hash.to_string(),
                verified_by: verified_by.to_string(),
            },
        );
        Ok(())
    }

    pub fn get(&self, event_id: &str) -> Option<&CivilEvent> {
        self.events.get(event_id)
    }

    pub fn log_access(&mut self, event_id: &str, accessor: &str, purpose: &str, accessed_at: u64) -> Result<(), GovError> {
        if !self.events.contains_key(event_id) {
            return Err(GovError::NotFound(event_id.into()));
        }
        if accessor.trim().is_empty() || purpose.trim().is_empty() {
            return Err(GovError::InvalidInput("accessor and purpose required.".into()));
        }
        self.access_logs.push(AccessLogEntry {
            event_id: event_id.to_string(),
            accessor: accessor.to_string(),
            purpose: purpose.to_string(),
            accessed_at,
        });
        Ok(())
    }

    pub fn access_logs_for(&self, event_id: &str) -> Vec<&AccessLogEntry> {
        self.access_logs.iter().filter(|l| l.event_id == event_id).collect()
    }

    pub fn list_by_kind(&self, kind: &str) -> Vec<&CivilEvent> {
        self.events.values().filter(|e| e.event_kind == kind).collect()
    }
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
    fn records_immutable_civil_events_and_access_logs() {
        let mut reg = CivilRegistry::default();
        reg.record("ev1", "birth", "0xh1", "registrar").unwrap();
        assert!(reg.record("ev1", "birth", "0xh2", "registrar").is_err());
        assert_eq!(reg.get("ev1").unwrap().event_kind, "birth");
        assert_eq!(reg.list_by_kind("birth").len(), 1);
        reg.log_access("ev1", "auditor_1", "passport_check", 500).unwrap();
        assert_eq!(reg.access_logs_for("ev1").len(), 1);
    }

    #[test]
    fn keeps_citizen_pii_in_db_and_commitment_on_chain() {
        let mut values = BTreeMap::new();
        values.insert("record_hash".into(), "0xcivil1".into());
        values.insert("citizen_name".into(), "Asha Rao".into());
        let (on_chain, db) = route_storage(CIVIL_EVENT_SCHEMA, &values);
        assert_eq!(on_chain.get("record_hash").map(String::as_str), Some("0xcivil1"));
        assert!(!on_chain.contains_key("citizen_name"));
        assert_eq!(db.get("record_hash").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert_eq!(db.get("citizen_name").map(String::as_str), Some("Asha Rao"));
    }
}
