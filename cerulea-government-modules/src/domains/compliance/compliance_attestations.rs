use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, GovError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "compliance-attestations",
    title: "Compliance Attestations",
    raw_category: "Compliance",
    domain: "compliance",
    division: Some("govt"),
    blurb: "Policy attestations with reviews and expiries.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Compliance Attestations"];
pub const ACTIONS: &[&str] = &["attest_compliance", "check_validity", "revoke_attestation", "by_framework"];

pub const ATTESTATION_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "framework", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "subject", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "valid_until", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "revoked", field_type: "boolean", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "audit_report_url", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
    FieldSchema { name: "reviewer_notes", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: true },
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
pub struct ComplianceAttestation {
    pub id: String,
    pub framework: String,
    pub subject: String,
    pub valid_until: u64,
    pub revoked: bool,
}

/// Regulatory compliance attestation ledger with framework tagging and expiry checks.
#[derive(Debug, Default)]
pub struct ComplianceAttestationLedger {
    items: BTreeMap<String, ComplianceAttestation>,
}

impl ComplianceAttestationLedger {
    pub fn attest(&mut self, id: &str, framework: &str, subject: &str, valid_until: u64) -> Result<(), GovError> {
        if id.trim().is_empty() || framework.trim().is_empty() || subject.trim().is_empty() {
            return Err(GovError::InvalidInput("id, framework, and subject required.".into()));
        }
        self.items.insert(
            id.to_string(),
            ComplianceAttestation {
                id: id.to_string(),
                framework: framework.to_string(),
                subject: subject.to_string(),
                valid_until,
                revoked: false,
            },
        );
        Ok(())
    }

    pub fn is_valid(&self, id: &str, now: u64) -> bool {
        self.items.get(id).map(|a| !a.revoked && now <= a.valid_until).unwrap_or(false)
    }

    pub fn revoke(&mut self, id: &str) -> Result<(), GovError> {
        let a = self.items.get_mut(id).ok_or_else(|| GovError::NotFound("Attestation not found.".into()))?;
        a.revoked = true;
        Ok(())
    }

    pub fn by_framework(&self, framework: &str, now: u64) -> Vec<&ComplianceAttestation> {
        self.items
            .values()
            .filter(|a| a.framework == framework && !a.revoked && now <= a.valid_until)
            .collect()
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
    fn attests_checks_expiry_filters_and_revokes() {
        let mut l = ComplianceAttestationLedger::default();
        l.attest("att1", "ISO-27001", "agency_a", 500).unwrap();
        assert!(l.is_valid("att1", 100));
        assert_eq!(l.by_framework("ISO-27001", 100).len(), 1);
        assert!(!l.is_valid("att1", 501));
        l.revoke("att1").unwrap();
        assert!(!l.is_valid("att1", 100));
        assert_eq!(l.by_framework("ISO-27001", 100).len(), 0);
    }

    #[test]
    fn routes_framework_on_chain_and_notes_to_db() {
        let mut values = BTreeMap::new();
        values.insert("framework".into(), "ISO-27001".into());
        values.insert("reviewer_notes".into(), "internal finding".into());
        let (on_chain, db) = route_storage(ATTESTATION_SCHEMA, &values);
        assert_eq!(on_chain.get("framework").map(String::as_str), Some("ISO-27001"));
        assert!(!on_chain.contains_key("reviewer_notes"));
        assert_eq!(db.get("framework").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert_eq!(db.get("reviewer_notes").map(String::as_str), Some("internal finding"));
    }
}
