use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "ent-audit",
    title: "Audit-Grade Logging",
    raw_category: "Enterprise",
    domain: "enterprise",
    division: Some("enterprise"),
    blurb: "Legal-grade, exportable, long-retention audit trails for every action.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Audit Grade Logging"];
pub const ACTIONS: &[&str] = &["append", "verify_chain", "retention_secs", "len"];

pub const AUDIT_ENTRY_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "seq", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "actor", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "action", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "target", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "timestamp", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "prev_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "entry_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "ip_address", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
    FieldSchema { name: "request_payload", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: true },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

fn chain_digest(prev: u64, actor: &str, action: &str, target: &str, ts: u64) -> u64 {
    let mut buf = Vec::with_capacity(20 + actor.len() + action.len() + target.len());
    buf.extend_from_slice(&prev.to_be_bytes());
    for s in [actor, action, target] {
        buf.extend_from_slice(s.as_bytes());
        buf.push(0);
    }
    buf.extend_from_slice(&ts.to_be_bytes());
    crate::crypto::sha256_u64(&buf)
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AuditEntry {
    pub seq: u64,
    pub actor: String,
    pub action: String,
    pub target: String,
    pub timestamp: u64,
    pub prev_hash: u64,
    pub entry_hash: u64,
}

/// Tamper-evident hash-chained audit log with retention floor checks.
pub struct AuditGradeLoggingEngine {
    retention_secs: u64,
    entries: Vec<AuditEntry>,
}

impl AuditGradeLoggingEngine {
    pub fn new(retention_secs: u64) -> Result<Self, EnterpriseError> {
        if retention_secs == 0 {
            return Err(EnterpriseError::InvalidInput("retention_secs must be positive".into()));
        }
        Ok(Self {
            retention_secs,
            entries: Vec::new(),
        })
    }

    pub fn append(&mut self, actor: &str, action: &str, target: &str, timestamp: u64) -> Result<AuditEntry, EnterpriseError> {
        if actor.trim().is_empty() || action.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("actor and action are required".into()));
        }
        let prev_hash = self.entries.last().map(|e| e.entry_hash).unwrap_or(0);
        let entry_hash = chain_digest(prev_hash, actor, action, target, timestamp);
        let entry = AuditEntry {
            seq: (self.entries.len() as u64) + 1,
            actor: actor.to_string(),
            action: action.to_string(),
            target: target.to_string(),
            timestamp,
            prev_hash,
            entry_hash,
        };
        self.entries.push(entry.clone());
        Ok(entry)
    }

    pub fn verify_chain(&self) -> bool {
        let mut expected_prev = 0u64;
        for e in &self.entries {
            if e.prev_hash != expected_prev {
                return false;
            }
            let recomputed = chain_digest(e.prev_hash, &e.actor, &e.action, &e.target, e.timestamp);
            if e.entry_hash != recomputed {
                return false;
            }
            expected_prev = e.entry_hash;
        }
        true
    }

    pub fn retention_secs(&self) -> u64 {
        self.retention_secs
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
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
    fn verifies_tamper_evident_hash_chain() {
        let mut log = AuditGradeLoggingEngine::new(365 * 86_400).unwrap();
        log.append("alice", "role.grant", "bob", 100).unwrap();
        log.append("bob", "tx.approve", "wire_1", 110).unwrap();
        assert_eq!(log.len(), 2);
        assert!(log.verify_chain());
    }
}
