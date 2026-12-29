use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "rollup-fault-proofs",
    title: "Fault/Fraud Proofs (Optimistic)",
    raw_category: "Rollups & Interop",
    domain: "rollups_interop",
    division: None,
    blurb: "Challenge protocol for optimistic rollups.",
    depends_on: &["bridge-contracts-l1l2"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Rollup Fault Proofs"];
pub const ACTIONS: &[&str] = &["open", "resolve"];

pub const DISPUTE_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "target_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "evidence_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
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
pub enum DisputeStatus { Open, Upheld, Dismissed }

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DisputeRecord {
    pub id: String,
    pub target_id: String,
    pub evidence_hash: String,
    pub status: DisputeStatus,
}

/// Dispute/recall engine supporting claim filing and arbiter resolution.
pub struct RollupFaultProofsEngine {
    arbiter: String,
    disputes: BTreeMap<String, DisputeRecord>,
}

impl RollupFaultProofsEngine {
    pub fn new(arbiter: &str) -> Result<Self, EnterpriseError> {
        if arbiter.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("arbiter is required".into()));
        }
        Ok(Self { arbiter: arbiter.to_string(), disputes: BTreeMap::new() })
    }

    pub fn open(&mut self, id: &str, target_id: &str, evidence_hash: &str) -> Result<(), EnterpriseError> {
        if id.trim().is_empty() || target_id.trim().is_empty() || evidence_hash.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("id, target_id, and evidence_hash required".into()));
        }
        if self.disputes.contains_key(id) {
            return Err(EnterpriseError::AlreadyExists(id.into()));
        }
        self.disputes.insert(id.to_string(), DisputeRecord {
            id: id.to_string(),
            target_id: target_id.to_string(),
            evidence_hash: evidence_hash.to_string(),
            status: DisputeStatus::Open,
        });
        Ok(())
    }

    pub fn resolve(&mut self, caller: &str, id: &str, uphold: bool) -> Result<DisputeStatus, EnterpriseError> {
        if caller != self.arbiter {
            return Err(EnterpriseError::Unauthorized("only arbiter can resolve".into()));
        }
        let d = self.disputes.get_mut(id).ok_or_else(|| EnterpriseError::NotFound(id.into()))?;
        if d.status != DisputeStatus::Open {
            return Err(EnterpriseError::Restricted("dispute already resolved".into()));
        }
        d.status = if uphold { DisputeStatus::Upheld } else { DisputeStatus::Dismissed };
        Ok(d.status)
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
    fn opens_and_resolves_disputes_once() {
        let mut eng = RollupFaultProofsEngine::new("arb").unwrap();
        eng.open("d1", "batch_7", "0xproof").unwrap();
        assert_eq!(eng.resolve("arb", "d1", true).unwrap(), DisputeStatus::Upheld);
        assert!(matches!(eng.resolve("arb", "d1", false), Err(EnterpriseError::Restricted(_))));
    }
}
