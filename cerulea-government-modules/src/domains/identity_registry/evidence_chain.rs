use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, GovError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "evidence-chain",
    title: "Evidence Chain",
    raw_category: "Identity & Registry",
    domain: "identity_registry",
    division: Some("govt"),
    blurb: "Immutable evidence/events with attachments.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Evidence Chain"];
pub const ACTIONS: &[&str] = &["seal_evidence", "transfer_custody", "current_custodian", "custody_history"];

pub const EVIDENCE_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "seal_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "custodian", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "handoff_count", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "attachment_uri", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
    FieldSchema { name: "case_notes", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: true },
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
pub struct CustodyTransfer {
    pub from: String,
    pub to: String,
    pub timestamp: u64,
    pub seal_hash: String,
}

/// Chain-of-custody evidence ledger verifying uninterrupted custodian handoffs.
#[derive(Debug, Default)]
pub struct EvidenceChainLedger {
    custodian: BTreeMap<String, String>,
    history: BTreeMap<String, Vec<CustodyTransfer>>,
}

impl EvidenceChainLedger {
    pub fn seal(&mut self, evidence_id: &str, custodian: &str, seal_hash: &str) -> Result<(), GovError> {
        if self.custodian.contains_key(evidence_id) {
            return Err(GovError::AlreadyExists("Evidence already sealed.".into()));
        }
        if evidence_id.trim().is_empty() || custodian.trim().is_empty() || seal_hash.trim().is_empty() {
            return Err(GovError::InvalidInput("evidence_id, custodian, and seal_hash required.".into()));
        }
        self.custodian.insert(evidence_id.to_string(), custodian.to_string());
        self.history.insert(evidence_id.to_string(), Vec::new());
        Ok(())
    }

    pub fn transfer_custody(&mut self, evidence_id: &str, from: &str, to: &str, ts: u64, seal_hash: &str) -> Result<(), GovError> {
        if to.trim().is_empty() || seal_hash.trim().is_empty() {
            return Err(GovError::InvalidInput("recipient custodian and seal_hash required.".into()));
        }
        let cur = self.custodian.get_mut(evidence_id).ok_or_else(|| GovError::NotFound("Evidence not found.".into()))?;
        if cur != from {
            return Err(GovError::Unauthorized("Sender is not current custodian.".into()));
        }
        *cur = to.to_string();
        self.history.entry(evidence_id.to_string()).or_default().push(CustodyTransfer {
            from: from.to_string(),
            to: to.to_string(),
            timestamp: ts,
            seal_hash: seal_hash.to_string(),
        });
        Ok(())
    }

    pub fn current_custodian(&self, evidence_id: &str) -> Option<&str> {
        self.custodian.get(evidence_id).map(String::as_str)
    }

    pub fn handoff_count(&self, evidence_id: &str) -> usize {
        self.history.get(evidence_id).map(|h| h.len()).unwrap_or(0)
    }

    pub fn custody_history(&self, evidence_id: &str) -> &[CustodyTransfer] {
        self.history.get(evidence_id).map(Vec::as_slice).unwrap_or(&[])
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
    fn tracks_unbroken_custody_chain() {
        let mut ev = EvidenceChainLedger::default();
        ev.seal("ev1", "officer", "0xs1").unwrap();
        assert!(ev.transfer_custody("ev1", "other", "lab", 10, "0xs2").is_err());
        ev.transfer_custody("ev1", "officer", "lab", 10, "0xs2").unwrap();
        assert_eq!(ev.current_custodian("ev1"), Some("lab"));
        assert_eq!(ev.handoff_count("ev1"), 1);
        assert_eq!(ev.custody_history("ev1")[0].seal_hash, "0xs2");
    }

    #[test]
    fn keeps_case_notes_in_db_and_seal_hash_on_chain() {
        let mut values = BTreeMap::new();
        values.insert("seal_hash".into(), "0xseal1".into());
        values.insert("case_notes".into(), "sealed physical exhibit".into());
        let (on_chain, db) = route_storage(EVIDENCE_SCHEMA, &values);
        assert_eq!(on_chain.get("seal_hash").map(String::as_str), Some("0xseal1"));
        assert!(!on_chain.contains_key("case_notes"));
        assert_eq!(db.get("seal_hash").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert_eq!(db.get("case_notes").map(String::as_str), Some("sealed physical exhibit"));
    }
}
