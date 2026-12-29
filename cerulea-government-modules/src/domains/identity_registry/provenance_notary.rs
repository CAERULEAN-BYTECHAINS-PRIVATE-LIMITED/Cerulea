use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, GovError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "provenance-notary",
    title: "Provenance Notary",
    raw_category: "Identity & Registry",
    domain: "identity_registry",
    division: Some("govt"),
    blurb: "Hash/timestamp anchor and verification.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Provenance Notary"];
pub const ACTIONS: &[&str] = &["notarize_document", "verify_document", "revoke_notarization", "list_by_notary"];

pub const NOTARIZATION_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "doc_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "notary", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "timestamp", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "revoked", field_type: "boolean", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "document_title", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
    FieldSchema { name: "submitted_by", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
    FieldSchema { name: "revoke_reason", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: false },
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
pub struct NotarizationRecord {
    pub doc_hash: String,
    pub notary: String,
    pub timestamp: u64,
    pub revoked: bool,
    pub revoke_reason: Option<String>,
}

/// Immutable document notarization registry anchoring content hashes with timestamps.
#[derive(Debug, Default)]
pub struct ProvenanceNotary {
    entries: BTreeMap<String, NotarizationRecord>,
}

impl ProvenanceNotary {
    pub fn notarize(&mut self, doc_hash: &str, notary: &str, timestamp: u64) -> Result<(), GovError> {
        if doc_hash.trim().is_empty() || notary.trim().is_empty() {
            return Err(GovError::InvalidInput("doc_hash and notary required.".into()));
        }
        if self.entries.contains_key(doc_hash) {
            return Err(GovError::AlreadyExists("Document already notarized.".into()));
        }
        self.entries.insert(
            doc_hash.to_string(),
            NotarizationRecord {
                doc_hash: doc_hash.to_string(),
                notary: notary.to_string(),
                timestamp,
                revoked: false,
                revoke_reason: None,
            },
        );
        Ok(())
    }

    pub fn verify(&self, doc_hash: &str) -> Option<(&str, u64)> {
        self.entries
            .get(doc_hash)
            .filter(|r| !r.revoked)
            .map(|r| (r.notary.as_str(), r.timestamp))
    }

    pub fn record(&self, doc_hash: &str) -> Option<&NotarizationRecord> {
        self.entries.get(doc_hash)
    }

    pub fn revoke(&mut self, caller: &str, doc_hash: &str, reason: &str) -> Result<(), GovError> {
        let entry = self
            .entries
            .get_mut(doc_hash)
            .ok_or_else(|| GovError::NotFound(doc_hash.into()))?;
        if caller != entry.notary {
            return Err(GovError::Unauthorized("Only the original notary can revoke.".into()));
        }
        entry.revoked = true;
        entry.revoke_reason = Some(reason.to_string());
        Ok(())
    }

    pub fn list_by_notary(&self, notary: &str) -> Vec<&NotarizationRecord> {
        self.entries.values().filter(|r| r.notary == notary).collect()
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
    fn notarizes_verifies_and_revokes_document_hash() {
        let mut n = ProvenanceNotary::default();
        n.notarize("0xdoc1", "officer", 100).unwrap();
        assert!(n.notarize("0xdoc1", "other", 200).is_err());
        assert_eq!(n.verify("0xdoc1"), Some(("officer", 100)));
        assert_eq!(n.list_by_notary("officer").len(), 1);
        assert!(n.revoke("impostor", "0xdoc1", "bad").is_err());
        n.revoke("officer", "0xdoc1", "superseded").unwrap();
        assert_eq!(n.verify("0xdoc1"), None);
        assert!(n.record("0xdoc1").unwrap().revoked);
    }

    #[test]
    fn routes_hash_on_chain_and_title_to_db() {
        let mut values = BTreeMap::new();
        values.insert("doc_hash".into(), "0xabc".into());
        values.insert("document_title".into(), "Secret Deed".into());
        let (on_chain, db) = route_storage(NOTARIZATION_SCHEMA, &values);
        assert_eq!(on_chain.get("doc_hash").map(String::as_str), Some("0xabc"));
        assert!(!on_chain.contains_key("document_title"));
        assert_eq!(db.get("doc_hash").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert_eq!(db.get("document_title").map(String::as_str), Some("Secret Deed"));
        assert!(sql_ddl("notarizations", NOTARIZATION_SCHEMA).contains("doc_hash"));
    }
}
