use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "private-payments-shielded",
    title: "Private Payments (Shielded Pools)",
    raw_category: "Privacy & Identity",
    domain: DappDomain::IdentityAccess,
    division: None,
    blurb: "Shielded transfers with view keys and compliance hooks.",
    depends_on: &["erc20", "wallet-auth"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by private-payments-shielded.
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
pub struct ShieldedPoolState {
    commitments: BTreeSet<String>,
    spent_nullifiers: BTreeSet<String>,
}

impl ShieldedPoolState {
    pub fn deposit_commitment(&mut self, commitment: &str) -> Result<(), ModuleError> {
        require_non_empty(commitment, "commitment")?;
        if !self.commitments.insert(commitment.to_string()) {
            return Err(ModuleError::AlreadyExists("Commitment already exists".into()));
        }
        Ok(())
    }

    pub fn spend(&mut self, nullifier: &str) -> Result<(), ModuleError> {
        require_non_empty(nullifier, "nullifier")?;
        if !self.spent_nullifiers.insert(nullifier.to_string()) {
            return Err(ModuleError::Unauthorized("Nullifier already spent".into()));
        }
        Ok(())
    }

    pub fn has_commitment(&self, commitment: &str) -> bool {
        self.commitments.contains(commitment)
    }
}

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const PRIVATE_PAYMENTS_SHIELDED_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "ownerId", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "referenceKey", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "requireViewKeyForWithdraw", field_type: "boolean", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "minWithdrawalDelaySec", field_type: "integer", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "amount", field_type: "decimal", storage: FieldStorage::Database, required: true, unique: false, private: true },
    FieldSchema { name: "currency", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "createdAt", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "updatedAt", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

pub const PRIVATE_PAYMENTS_EVENT_SCHEMA: &[FieldSchema] = &[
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
    fn prevents_duplicate_commitments_and_double_spends() {
        let mut pool = ShieldedPoolState::default();
        pool.deposit_commitment("0xcomm1").unwrap();
        assert!(pool.has_commitment("0xcomm1"));
        assert!(pool.deposit_commitment("0xcomm1").is_err());
        pool.spend("0xnull1").unwrap();
        assert!(pool.spend("0xnull1").is_err());
    }

    #[test]
    fn keeps_shielded_amount_private_in_db_and_commitment_ref_on_chain() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "pp-1".into());
        row.insert("referenceKey".into(), "0xcomm_ref".into());
        row.insert("amount".into(), "250.00".into());
        row.insert("status".into(), "settled".into());
        let (on_chain, local_db) = route_storage(PRIVATE_PAYMENTS_SHIELDED_SCHEMA, &row);
        assert_eq!(on_chain.get("referenceKey").map(String::as_str), Some("0xcomm_ref"));
        assert!(!on_chain.contains_key("amount"));
        assert_eq!(local_db.get("referenceKey").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert_eq!(local_db.get("amount").map(String::as_str), Some("250.00"));
        assert!(sql_ddl("private_payments", PRIVATE_PAYMENTS_SHIELDED_SCHEMA).contains("DEFAULT 'stored_on_chain'"));
    }
}
