use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "contract-verification",
    title: "Contract Verification",
    raw_category: "apis-devex",
    domain: "apis_devex",
    division: None,
    blurb: "Verify contract sources for transparency.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];
pub const ACTIONS: &[&str] = &["submit", "finalize", "record", "is_verified"];

pub const VERIFICATION_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "address", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "contract_name", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "compiler_version", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "source_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "deployed_bytecode_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "compiled_bytecode_hash", field_type: "hash", storage: FieldStorage::OnChain, required: false, unique: true, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "submitted_by", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "submitted_at", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "verified_at", field_type: "string", storage: FieldStorage::OnChain, required: false, unique: false, private: false },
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
pub enum VerificationStatus {
    Pending,
    Verified,
    Mismatch,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VerificationRecord {
    pub address: String,
    pub contract_name: String,
    pub compiler_version: String,
    pub source_hash: String,
    pub deployed_bytecode_hash: String,
    pub compiled_bytecode_hash: Option<String>,
    pub status: VerificationStatus,
    pub submitted_by: String,
    pub submitted_at: u64,
    pub verified_at: Option<u64>,
}

/// Manages contract source verification submissions, deterministic bytecode hash matching,
/// verifier authorization, and verified-contract lookups.
pub struct ContractVerificationEngine {
    verifier: String,
    records: BTreeMap<String, VerificationRecord>,
}

impl ContractVerificationEngine {
    pub fn new(verifier: &str) -> Result<Self, EnterpriseError> {
        if verifier.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("verifier is required".into()));
        }
        Ok(Self {
            verifier: verifier.to_string(),
            records: BTreeMap::new(),
        })
    }

    pub fn submit(
        &mut self,
        caller: &str,
        address: &str,
        contract_name: &str,
        compiler_version: &str,
        source_hash: &str,
        deployed_bytecode_hash: &str,
        now: u64,
    ) -> Result<VerificationRecord, EnterpriseError> {
        let addr = address.to_ascii_lowercase();
        if addr.trim().is_empty()
            || contract_name.trim().is_empty()
            || compiler_version.trim().is_empty()
            || source_hash.trim().is_empty()
            || deployed_bytecode_hash.trim().is_empty()
        {
            return Err(EnterpriseError::InvalidInput("all verification fields are required".into()));
        }
        if let Some(existing) = self.records.get(&addr) {
            if existing.status == VerificationStatus::Verified {
                return Err(EnterpriseError::AlreadyExists(format!(
                    "contract {addr} is already verified"
                )));
            }
        }
        let rec = VerificationRecord {
            address: addr.clone(),
            contract_name: contract_name.to_string(),
            compiler_version: compiler_version.to_string(),
            source_hash: source_hash.to_string(),
            deployed_bytecode_hash: deployed_bytecode_hash.to_ascii_lowercase(),
            compiled_bytecode_hash: None,
            status: VerificationStatus::Pending,
            submitted_by: caller.to_string(),
            submitted_at: now,
            verified_at: None,
        };
        self.records.insert(addr, rec.clone());
        Ok(rec)
    }

    pub fn finalize(
        &mut self,
        caller: &str,
        address: &str,
        compiled_bytecode_hash: &str,
        now: u64,
    ) -> Result<VerificationStatus, EnterpriseError> {
        if caller != self.verifier {
            return Err(EnterpriseError::Unauthorized("only verifier can finalize verification".into()));
        }
        let addr = address.to_ascii_lowercase();
        let rec = self
            .records
            .get_mut(&addr)
            .ok_or_else(|| EnterpriseError::NotFound(addr))?;
        let norm_compiled = compiled_bytecode_hash.to_ascii_lowercase();
        let status = if norm_compiled == rec.deployed_bytecode_hash {
            VerificationStatus::Verified
        } else {
            VerificationStatus::Mismatch
        };
        rec.compiled_bytecode_hash = Some(norm_compiled);
        rec.status = status;
        rec.verified_at = Some(now);
        Ok(status)
    }

    pub fn record(&self, address: &str) -> Option<&VerificationRecord> {
        self.records.get(&address.to_ascii_lowercase())
    }

    pub fn is_verified(&self, address: &str) -> bool {
        self.record(address)
            .map(|r| r.status == VerificationStatus::Verified)
            .unwrap_or(false)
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
    fn verifies_matching_bytecode_and_blocks_reverify() {
        let mut eng = ContractVerificationEngine::new("build_worker").unwrap();
        eng.submit("dev", "0xABC", "Token", "0.8.24", "0xsrc1", "0xBYTE1", 10)
            .unwrap();
        assert_eq!(
            eng.finalize("build_worker", "0xabc", "0xWRONG", 11).unwrap(),
            VerificationStatus::Mismatch
        );
        assert!(!eng.is_verified("0xabc"));

        eng.submit("dev", "0xabc", "Token", "0.8.24", "0xsrc2", "0xbyte1", 12)
            .unwrap();
        assert_eq!(
            eng.finalize("build_worker", "0xabc", "0xbyte1", 13).unwrap(),
            VerificationStatus::Verified
        );
        assert!(eng.is_verified("0xABC"));

        assert!(matches!(
            eng.submit("dev", "0xabc", "Token", "0.8.24", "0xsrc3", "0xbyte1", 14),
            Err(EnterpriseError::AlreadyExists(_))
        ));
    }
}
