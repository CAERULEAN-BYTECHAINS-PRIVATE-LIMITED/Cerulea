use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "kyc",
    title: "KYC / Identity Verification",
    raw_category: "identity-access",
    domain: DappDomain::IdentityAccess,
    division: None,
    blurb: "Verify user identity and gate restricted features.",
    depends_on: &["wallet-auth"],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["KYCRecord"];

/// Builds the Blueprint fragment contributed by kyc.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use crate::types::ModuleError;
use crate::validator::require_non_empty;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum KycStatus {
    Pending,
    Approved,
    Rejected,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KycRecord {
    pub account_id: String,
    pub tier: u8,
    pub status: KycStatus,
    pub expires_at: u64,
    pub attestation_hash: String,
}

#[derive(Debug, Default)]
pub struct KycState {
    records: BTreeMap<String, KycRecord>,
}

impl KycState {
    pub fn submit(
        &mut self,
        account_id: &str,
        tier: u8,
        attestation_hash: &str,
    ) -> Result<(), ModuleError> {
        require_non_empty(account_id, "account_id")?;
        require_non_empty(attestation_hash, "attestation_hash")?;
        self.records.insert(
            account_id.to_string(),
            KycRecord {
                account_id: account_id.to_string(),
                tier,
                status: KycStatus::Pending,
                expires_at: 0,
                attestation_hash: attestation_hash.to_string(),
            },
        );
        Ok(())
    }

    pub fn approve(&mut self, account_id: &str, expires_at: u64) -> Result<(), ModuleError> {
        let rec = self
            .records
            .get_mut(account_id)
            .ok_or_else(|| ModuleError::NotFound("KYC submission not found".into()))?;
        rec.status = KycStatus::Approved;
        rec.expires_at = expires_at;
        Ok(())
    }

    pub fn reject(&mut self, account_id: &str) -> Result<(), ModuleError> {
        let rec = self
            .records
            .get_mut(account_id)
            .ok_or_else(|| ModuleError::NotFound("KYC submission not found".into()))?;
        rec.status = KycStatus::Rejected;
        Ok(())
    }

    pub fn is_verified(&self, account_id: &str, min_tier: u8, now: u64) -> bool {
        self.records
            .get(account_id)
            .map(|r| r.status == KycStatus::Approved && r.tier >= min_tier && now <= r.expires_at)
            .unwrap_or(false)
    }
}

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

/// Canonical `KYCRecord` schema: `status` anchored on-chain; raw PII `data` private DB only.
pub const KYC_RECORD_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "userId", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "provider", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "data", field_type: "json", storage: FieldStorage::Database, required: true, unique: false, private: true },
    FieldSchema { name: "verifiedAt", field_type: "datetime", storage: FieldStorage::Database, required: false, unique: false, private: false },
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
    fn gates_features_by_approval_tier_and_expiry() {
        let mut kyc = KycState::default();
        kyc.submit("alice", 2, "0xatt1").unwrap();
        assert!(!kyc.is_verified("alice", 1, 100));
        kyc.approve("alice", 500).unwrap();
        assert!(kyc.is_verified("alice", 2, 100));
        assert!(!kyc.is_verified("alice", 3, 100));
        assert!(!kyc.is_verified("alice", 1, 600));
        kyc.reject("alice").unwrap();
        assert!(!kyc.is_verified("alice", 1, 100));
    }

    #[test]
    fn keeps_kyc_pii_in_db_and_status_on_chain() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "k-1".into());
        row.insert("status".into(), "approved".into());
        row.insert("data".into(), "{\"id_doc\":\"secret\"}".into());
        let (on_chain, local_db) = route_storage(KYC_RECORD_SCHEMA, &row);
        assert_eq!(on_chain.get("status").map(String::as_str), Some("approved"));
        assert!(!on_chain.contains_key("data"));
        assert_eq!(local_db.get("status").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert_eq!(local_db.get("data").map(String::as_str), Some("{\"id_doc\":\"secret\"}"));
        assert!(sql_ddl("kyc_record", KYC_RECORD_SCHEMA).contains("DEFAULT 'stored_on_chain'"));
    }
}
