use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec};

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

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

use crate::types::GovError;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CivilEvent { pub event_id: String, pub event_kind: String, pub record_hash: String, pub verified_by: String }

/// Sovereign civil registry recording birth/marriage/vital event commitments.
#[derive(Debug, Default)]
pub struct CivilRegistry {
    events: BTreeMap<String, CivilEvent>,
}

impl CivilRegistry {
    pub fn record(&mut self, event_id: &str, event_kind: &str, record_hash: &str, verified_by: &str) -> Result<(), GovError> {
        if event_id.trim().is_empty() || record_hash.trim().is_empty() { return Err(GovError::InvalidInput("event_id and record_hash required.".into())); }
        if self.events.contains_key(event_id) { return Err(GovError::AlreadyExists("Civil event already recorded.".into())); }
        self.events.insert(event_id.to_string(), CivilEvent { event_id: event_id.to_string(), event_kind: event_kind.to_string(), record_hash: record_hash.to_string(), verified_by: verified_by.to_string() });
        Ok(())
    }

    pub fn get(&self, event_id: &str) -> Option<&CivilEvent> { self.events.get(event_id) }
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
    fn records_immutable_civil_events() {
        let mut reg = CivilRegistry::default();
        reg.record("ev1", "birth", "0xh1", "registrar").unwrap();
        assert!(reg.record("ev1", "birth", "0xh2", "registrar").is_err());
        assert_eq!(reg.get("ev1").unwrap().event_kind, "birth");
    }
}
