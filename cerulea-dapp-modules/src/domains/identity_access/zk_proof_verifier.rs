use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "zk-proof-verifier",
    title: "ZK Proof Verifier",
    raw_category: "Privacy & Cryptography",
    domain: DappDomain::IdentityAccess,
    division: None,
    blurb: "On-chain verification of user-supplied proofs.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by zk-proof-verifier.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use std::collections::BTreeSet;

use crate::types::ModuleError;
use crate::validator::require_non_empty;

#[derive(Debug, Default)]
pub struct ProofVerifierState {
    verifying_keys: BTreeMap<String, String>,
    consumed_nullifiers: BTreeSet<String>,
}

impl ProofVerifierState {
    pub fn register_vk(&mut self, circuit_id: &str, vk_hash: &str) -> Result<(), ModuleError> {
        require_non_empty(circuit_id, "circuit_id")?;
        require_non_empty(vk_hash, "vk_hash")?;
        self.verifying_keys
            .insert(circuit_id.to_string(), vk_hash.to_string());
        Ok(())
    }

    pub fn record_verified_proof(
        &mut self,
        circuit_id: &str,
        vk_hash: &str,
        nullifier: &str,
    ) -> Result<(), ModuleError> {
        require_non_empty(nullifier, "nullifier")?;
        let registered = self
            .verifying_keys
            .get(circuit_id)
            .ok_or_else(|| ModuleError::NotFound("Verifying key not registered".into()))?;
        if registered != vk_hash {
            return Err(ModuleError::Unauthorized("Verifying key hash mismatch".into()));
        }
        if !self.consumed_nullifiers.insert(nullifier.to_string()) {
            return Err(ModuleError::AlreadyExists("Proof nullifier already consumed".into()));
        }
        Ok(())
    }
}

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const ZK_PROOF_VERIFIER_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "ownerId", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "referenceKey", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "curve", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "config", field_type: "json", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "createdAt", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "updatedAt", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

pub const ZK_PROOF_VERIFIER_EVENT_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "recordId", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "actorId", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "action", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "details", field_type: "json", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "recordedAt", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::IdentityAccess);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn verifies_vk_and_blocks_proof_replay() {
        let mut verifier = ProofVerifierState::default();
        verifier.register_vk("age_over_18", "0xvk1").unwrap();
        assert!(verifier.record_verified_proof("age_over_18", "0xbad", "0xn1").is_err());
        verifier.record_verified_proof("age_over_18", "0xvk1", "0xn1").unwrap();
        assert!(verifier.record_verified_proof("age_over_18", "0xvk1", "0xn1").is_err());
    }

    #[test]
    fn routes_verifier_key_and_status_on_chain_with_marker_in_db() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "vp-1".into());
        row.insert("referenceKey".into(), "0xvk_ref".into());
        row.insert("curve".into(), "bn254".into());
        row.insert("status".into(), "verified".into());
        let (on_chain, local_db) = route_storage(ZK_PROOF_VERIFIER_SCHEMA, &row);
        assert_eq!(on_chain.get("referenceKey").map(String::as_str), Some("0xvk_ref"));
        assert!(!on_chain.contains_key("curve"));
        assert_eq!(local_db.get("referenceKey").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert!(sql_ddl("zk_proof_verifier", ZK_PROOF_VERIFIER_SCHEMA).contains("DEFAULT 'stored_on_chain'"));
    }
}
