use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "chain-audit-export",
    title: "Chain Audit Export",
    raw_category: "Enterprise",
    domain: "enterprise",
    division: Some("enterprise"),
    blurb: "Scheduled or on-demand regulator-format tx exports with cryptographic completeness proof.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Chain Audit Export"];
pub const ACTIONS: &[&str] = &["record_tx", "export_range"];

pub const EXPORT_BUNDLE_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "export_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "format", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "from_height", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "to_height", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "tx_count", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "completeness_digest", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "created_at", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "archive_url", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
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
pub enum ExportFormat {
    Csv,
    Jsonl,
    RegulatorXml,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExportBundle {
    pub export_id: String,
    pub format: ExportFormat,
    pub from_height: u64,
    pub to_height: u64,
    pub tx_count: usize,
    pub completeness_digest: u64,
    pub created_at: u64,
}

/// Builds immutable chain transaction export bundles with deterministic completeness digests.
pub struct ChainAuditExportEngine {
    auditor: String,
    indexed_txs: Vec<(u64, String)>,
    exports: BTreeMap<String, ExportBundle>,
    next_seq: u64,
}

impl ChainAuditExportEngine {
    pub fn new(auditor: &str) -> Result<Self, EnterpriseError> {
        if auditor.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("auditor is required".into()));
        }
        Ok(Self {
            auditor: auditor.to_string(),
            indexed_txs: Vec::new(),
            exports: BTreeMap::new(),
            next_seq: 1,
        })
    }

    pub fn record_tx(&mut self, height: u64, tx_hash: &str) -> Result<(), EnterpriseError> {
        if tx_hash.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("tx_hash is required".into()));
        }
        self.indexed_txs.push((height, tx_hash.to_string()));
        Ok(())
    }

    pub fn export_range(
        &mut self,
        caller: &str,
        format: ExportFormat,
        from_height: u64,
        to_height: u64,
        now: u64,
    ) -> Result<ExportBundle, EnterpriseError> {
        if caller != self.auditor {
            return Err(EnterpriseError::Unauthorized("only authorized auditor can export".into()));
        }
        if to_height < from_height {
            return Err(EnterpriseError::InvalidInput("to_height must be >= from_height".into()));
        }
        let matching: Vec<&(u64, String)> = self
            .indexed_txs
            .iter()
            .filter(|(h, _)| *h >= from_height && *h <= to_height)
            .collect();
        let mut buf = Vec::new();
        for (h, tx) in &matching {
            buf.extend_from_slice(&h.to_be_bytes());
            buf.extend_from_slice(tx.as_bytes());
            buf.push(0);
        }
        let digest = crate::crypto::sha256_u64(&buf);
        let export_id = format!("exp_{:06}", self.next_seq);
        self.next_seq += 1;
        let bundle = ExportBundle {
            export_id: export_id.clone(),
            format,
            from_height,
            to_height,
            tx_count: matching.len(),
            completeness_digest: digest,
            created_at: now,
        };
        self.exports.insert(export_id, bundle.clone());
        Ok(bundle)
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
    fn produces_deterministic_completeness_digest() {
        let mut eng = ChainAuditExportEngine::new("auditor").unwrap();
        eng.record_tx(10, "0xtx1").unwrap();
        eng.record_tx(11, "0xtx2").unwrap();
        eng.record_tx(15, "0xtx3").unwrap();

        let e1 = eng.export_range("auditor", ExportFormat::Jsonl, 10, 12, 100).unwrap();
        let e2 = eng.export_range("auditor", ExportFormat::Csv, 10, 12, 101).unwrap();
        assert_eq!(e1.tx_count, 2);
        assert_eq!(e1.completeness_digest, e2.completeness_digest);
    }
}
