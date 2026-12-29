use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, GovError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "govt-records-registry",
    title: "Public Records Registry",
    raw_category: "Government",
    domain: "government",
    division: Some("government"),
    blurb: "Tamper-proof registry for land, certificates, and licences, independently verifiable.",
    depends_on: &["did-vc-ledger"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Public Records Registry"];
pub const ACTIONS: &[&str] = &["authorize_department", "issue_record", "verify_record", "revoke_record"];

pub const PUBLIC_RECORD_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "kind", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "department", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "document_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "issued_at", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "revoked", field_type: "boolean", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "holder_id", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: true },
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

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RecordKind {
    LandDeed,
    Certificate,
    Licence,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PublicRecord {
    pub record_id: String,
    pub kind: RecordKind,
    pub department: String,
    pub holder_id: String,
    pub document_hash: String,
    pub issued_at: u64,
    pub revoked: bool,
    pub revoke_reason: Option<String>,
}

/// Tamper-proof public records registry supporting department-authorized issuance,
/// independent hash verification, and formal revocation.
pub struct PublicRecordsRegistry {
    admin: String,
    authorized_departments: BTreeSet<String>,
    records: BTreeMap<String, PublicRecord>,
}

impl PublicRecordsRegistry {
    pub fn new(admin: &str) -> Result<Self, GovError> {
        if admin.trim().is_empty() {
            return Err(GovError::InvalidInput("admin is required".into()));
        }
        let mut authorized_departments = BTreeSet::new();
        authorized_departments.insert(admin.to_string());
        Ok(Self {
            admin: admin.to_string(),
            authorized_departments,
            records: BTreeMap::new(),
        })
    }

    pub fn authorize_department(&mut self, caller: &str, department: &str) -> Result<(), GovError> {
        if caller != self.admin {
            return Err(GovError::Unauthorized("only admin can authorize departments".into()));
        }
        if department.trim().is_empty() {
            return Err(GovError::InvalidInput("department is required".into()));
        }
        self.authorized_departments.insert(department.to_string());
        Ok(())
    }

    pub fn issue_record(
        &mut self,
        department: &str,
        record_id: &str,
        kind: RecordKind,
        holder_id: &str,
        document_hash: &str,
        now: u64,
    ) -> Result<(), GovError> {
        if !self.authorized_departments.contains(department) {
            return Err(GovError::Unauthorized("department is not authorized".into()));
        }
        if record_id.trim().is_empty() || holder_id.trim().is_empty() || document_hash.trim().is_empty() {
            return Err(GovError::InvalidInput("record_id, holder_id, and document_hash required".into()));
        }
        if self.records.contains_key(record_id) {
            return Err(GovError::AlreadyExists(record_id.into()));
        }
        self.records.insert(
            record_id.to_string(),
            PublicRecord {
                record_id: record_id.to_string(),
                kind,
                department: department.to_string(),
                holder_id: holder_id.to_string(),
                document_hash: document_hash.to_string(),
                issued_at: now,
                revoked: false,
                revoke_reason: None,
            },
        );
        Ok(())
    }

    pub fn revoke_record(&mut self, caller: &str, record_id: &str, reason: &str) -> Result<(), GovError> {
        let rec = self
            .records
            .get_mut(record_id)
            .ok_or_else(|| GovError::NotFound(record_id.into()))?;
        if caller != self.admin && caller != rec.department {
            return Err(GovError::Unauthorized("only issuing department or admin can revoke".into()));
        }
        rec.revoked = true;
        rec.revoke_reason = Some(reason.to_string());
        Ok(())
    }

    pub fn verify_record(&self, record_id: &str, document_hash: &str) -> Result<&PublicRecord, GovError> {
        let rec = self
            .records
            .get(record_id)
            .ok_or_else(|| GovError::NotFound(record_id.into()))?;
        if rec.revoked {
            return Err(GovError::InvalidInput("record has been revoked".into()));
        }
        if rec.document_hash != document_hash {
            return Err(GovError::InvalidInput("document hash mismatch".into()));
        }
        Ok(rec)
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
    fn issues_verifies_and_revokes_public_records() {
        let mut reg = PublicRecordsRegistry::new("state_admin").unwrap();
        reg.authorize_department("state_admin", "revenue_dept").unwrap();
        reg.issue_record("revenue_dept", "deed_101", RecordKind::LandDeed, "cit_1", "0xdeed1", 100)
            .unwrap();
        assert!(reg.verify_record("deed_101", "0xdeed1").is_ok());
        assert!(reg.verify_record("deed_101", "0xwrong").is_err());
        reg.revoke_record("revenue_dept", "deed_101", "superseded").unwrap();
        assert!(reg.verify_record("deed_101", "0xdeed1").is_err());
    }
}
