use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, GovError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "govt-legal-audit",
    title: "Legal-Grade Audit Trail",
    raw_category: "Government",
    domain: "government",
    division: Some("government"),
    blurb: "Immutable, evidence-admissible record of every action for oversight and courts.",
    depends_on: &["evidence-chain"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Legal Grade Audit Trail"];
pub const ACTIONS: &[&str] = &["append_audit_record", "verify_chain", "records_by_department"];

pub const LEGAL_AUDIT_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "seq", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "actor", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "department", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "action", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "record_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "prev_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "evidence_ref", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
    FieldSchema { name: "payload_json", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: true },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

fn entry_digest(prev: u64, actor: &str, department: &str, action: &str, evidence_ref: &str, ts: u64) -> u64 {
    let mut buf = Vec::with_capacity(20 + actor.len() + department.len() + action.len() + evidence_ref.len());
    buf.extend_from_slice(&prev.to_be_bytes());
    for s in [actor, department, action, evidence_ref] {
        buf.extend_from_slice(s.as_bytes());
        buf.push(0);
    }
    buf.extend_from_slice(&ts.to_be_bytes());
    crate::crypto::sha256_u64(&buf)
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LegalAuditRecord {
    pub seq: u64,
    pub actor: String,
    pub department: String,
    pub action: String,
    pub evidence_ref: String,
    pub timestamp: u64,
    pub prev_hash: u64,
    pub record_hash: u64,
}

/// Append-only, hash-chained legal audit trail for oversight and court admissibility.
pub struct LegalGradeAuditTrailEngine {
    min_retention_days: u32,
    records: Vec<LegalAuditRecord>,
}

impl LegalGradeAuditTrailEngine {
    pub fn new(min_retention_days: u32) -> Result<Self, GovError> {
        if min_retention_days == 0 {
            return Err(GovError::InvalidInput("min_retention_days must be positive".into()));
        }
        Ok(Self {
            min_retention_days,
            records: Vec::new(),
        })
    }

    pub fn append(
        &mut self,
        actor: &str,
        department: &str,
        action: &str,
        evidence_ref: &str,
        timestamp: u64,
    ) -> Result<LegalAuditRecord, GovError> {
        if actor.trim().is_empty() || department.trim().is_empty() || action.trim().is_empty() {
            return Err(GovError::InvalidInput("actor, department, and action required".into()));
        }
        let prev_hash = self.records.last().map(|r| r.record_hash).unwrap_or(0);
        let record_hash = entry_digest(prev_hash, actor, department, action, evidence_ref, timestamp);
        let rec = LegalAuditRecord {
            seq: (self.records.len() as u64) + 1,
            actor: actor.to_string(),
            department: department.to_string(),
            action: action.to_string(),
            evidence_ref: evidence_ref.to_string(),
            timestamp,
            prev_hash,
            record_hash,
        };
        self.records.push(rec.clone());
        Ok(rec)
    }

    pub fn verify_integrity(&self) -> bool {
        let mut expected_prev = 0u64;
        for rec in &self.records {
            if rec.prev_hash != expected_prev {
                return false;
            }
            let recomputed = entry_digest(
                rec.prev_hash,
                &rec.actor,
                &rec.department,
                &rec.action,
                &rec.evidence_ref,
                rec.timestamp,
            );
            if rec.record_hash != recomputed {
                return false;
            }
            expected_prev = rec.record_hash;
        }
        true
    }

    pub fn min_retention_days(&self) -> u32 {
        self.min_retention_days
    }

    pub fn count(&self) -> usize {
        self.records.len()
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
    fn maintains_verifiable_legal_audit_chain() {
        let mut trail = LegalGradeAuditTrailEngine::new(3650).unwrap();
        trail.append("clerk_1", "revenue", "mutation.approve", "ev_1", 100).unwrap();
        trail.append("director_1", "revenue", "mutation.seal", "ev_2", 110).unwrap();
        assert_eq!(trail.count(), 2);
        assert!(trail.verify_integrity());
    }
}
