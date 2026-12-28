use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "audit-logs",
    title: "Audit Logs",
    raw_category: "compliance-safety",
    domain: DappDomain::ComplianceSecurityOps,
    division: None,
    blurb: "Tamper-evident logs for sensitive actions.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["AuditLog"];

/// Builds the Blueprint fragment contributed by audit-logs.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

pub use super::handlers::AuditTrail;

use crate::types::ModuleError;
use crate::validator::require_non_empty;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChainedAuditEntry {
    pub seq: u64,
    pub actor: String,
    pub action: String,
    pub resource: String,
    pub timestamp: u64,
    pub prev_hash: u64,
    pub entry_hash: u64,
}

fn chain_hash(seq: u64, prev: u64, actor: &str, action: &str, resource: &str, ts: u64) -> u64 {
    let mut buf = Vec::with_capacity(24 + actor.len() + action.len() + resource.len() + 3);
    buf.extend_from_slice(&seq.to_be_bytes());
    buf.extend_from_slice(&prev.to_be_bytes());
    buf.extend_from_slice(&ts.to_be_bytes());
    buf.extend_from_slice(actor.as_bytes());
    buf.push(0);
    buf.extend_from_slice(action.as_bytes());
    buf.push(0);
    buf.extend_from_slice(resource.as_bytes());
    crate::crypto::sha256_u64(&buf)
}

/// Tamper-evident append-only audit log with chained hash verification.
#[derive(Debug, Default)]
pub struct HashChainedAuditLog {
    entries: Vec<ChainedAuditEntry>,
}

impl HashChainedAuditLog {
    pub fn append(&mut self, actor: &str, action: &str, resource: &str, ts: u64) -> Result<u64, ModuleError> {
        require_non_empty(actor, "actor")?;
        require_non_empty(action, "action")?;
        require_non_empty(resource, "resource")?;
        let seq = (self.entries.len() as u64) + 1;
        let prev_hash = self.entries.last().map(|e| e.entry_hash).unwrap_or(0);
        let entry_hash = chain_hash(seq, prev_hash, actor, action, resource, ts);
        self.entries.push(ChainedAuditEntry {
            seq,
            actor: actor.to_string(),
            action: action.to_string(),
            resource: resource.to_string(),
            timestamp: ts,
            prev_hash,
            entry_hash,
        });
        Ok(seq)
    }

    pub fn verify_chain(&self) -> bool {
        let mut expected_prev = 0u64;
        for (i, e) in self.entries.iter().enumerate() {
            if e.seq != (i as u64) + 1 || e.prev_hash != expected_prev {
                return false;
            }
            let computed = chain_hash(e.seq, e.prev_hash, &e.actor, &e.action, &e.resource, e.timestamp);
            if e.entry_hash != computed { return false; }
            expected_prev = e.entry_hash;
        }
        true
    }
}

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const AUDIT_LOGS_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "actorId", field_type: "uuid", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "action", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "targetType", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "targetId", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "meta", field_type: "json", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "ip", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "ts", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::ComplianceSecurityOps);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn verifies_tamper_evident_hash_chain() {
        let mut log = HashChainedAuditLog::default();
        assert_eq!(log.append("alice", "deploy", "dep_1", 10).unwrap(), 1);
        assert_eq!(log.append("bob", "verify", "dep_1", 20).unwrap(), 2);
        assert!(log.verify_chain());
        log.entries[0].action = "tampered".into();
        assert!(!log.verify_chain());
    }

    #[test]
    fn routes_storage_and_generates_sql_ddl() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "rec-1".into());
        row.insert("actorId".into(), "db-val".into());
        let (on_chain, local_db) = route_storage(AUDIT_LOGS_SCHEMA, &row);
        assert!(on_chain.is_empty());
        assert!(sql_ddl("audit_logs", AUDIT_LOGS_SCHEMA).contains("audit_logs"));
        assert!(!on_chain.contains_key("actorId"));
        assert_eq!(local_db.get("actorId").map(String::as_str), Some("db-val"));
    }
}
