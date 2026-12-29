use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "ent-erp-connector",
    title: "ERP Connector",
    raw_category: "Enterprise",
    domain: "enterprise",
    division: Some("enterprise"),
    blurb: "Sync data with SAP, Oracle, or NetSuite so the chain fits your existing stack.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Erp Connector"];
pub const ACTIONS: &[&str] = &["record_sync", "mapping"];

pub const SYNC_MAPPING_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "erp_record_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "system", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "chain_digest", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "version", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "synced_at", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "erp_payload_json", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: true },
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
pub enum ErpSystem {
    Sap,
    Oracle,
    NetSuite,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SyncMapping {
    pub erp_record_id: String,
    pub system: ErpSystem,
    pub chain_digest: String,
    pub version: u64,
    pub synced_at: u64,
}

/// Tracks idempotent bidirectional sync state between ERP records and chain digests.
pub struct ErpConnectorEngine {
    operator: String,
    mappings: BTreeMap<String, SyncMapping>,
}

impl ErpConnectorEngine {
    pub fn new(operator: &str) -> Result<Self, EnterpriseError> {
        if operator.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("operator is required".into()));
        }
        Ok(Self {
            operator: operator.to_string(),
            mappings: BTreeMap::new(),
        })
    }

    pub fn record_sync(
        &mut self,
        caller: &str,
        system: ErpSystem,
        erp_record_id: &str,
        chain_digest: &str,
        now: u64,
    ) -> Result<u64, EnterpriseError> {
        if caller != self.operator {
            return Err(EnterpriseError::Unauthorized("only operator can sync ERP records".into()));
        }
        if erp_record_id.trim().is_empty() || chain_digest.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("erp_record_id and chain_digest required".into()));
        }
        let next_ver = self
            .mappings
            .get(erp_record_id)
            .map(|m| m.version + 1)
            .unwrap_or(1);
        self.mappings.insert(
            erp_record_id.to_string(),
            SyncMapping {
                erp_record_id: erp_record_id.to_string(),
                system,
                chain_digest: chain_digest.to_string(),
                version: next_ver,
                synced_at: now,
            },
        );
        Ok(next_ver)
    }

    pub fn mapping(&self, erp_record_id: &str) -> Option<&SyncMapping> {
        self.mappings.get(erp_record_id)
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
    fn tracks_versioned_erp_sync_mappings() {
        let mut erp = ErpConnectorEngine::new("sync_bot").unwrap();
        assert_eq!(erp.record_sync("sync_bot", ErpSystem::Sap, "INV-100", "0xh1", 10).unwrap(), 1);
        assert_eq!(erp.record_sync("sync_bot", ErpSystem::Sap, "INV-100", "0xh2", 20).unwrap(), 2);
        assert_eq!(erp.mapping("INV-100").unwrap().chain_digest, "0xh2");
    }
}
