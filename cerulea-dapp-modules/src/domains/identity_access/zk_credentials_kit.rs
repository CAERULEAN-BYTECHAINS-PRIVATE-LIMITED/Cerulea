use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "zk-credentials-kit",
    title: "ZK Credentials Kit",
    raw_category: "Privacy & Identity",
    domain: DappDomain::IdentityAccess,
    division: None,
    blurb: "Verify claims without revealing raw identity data.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by zk-credentials-kit.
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ZkCredential {
    pub credential_id: String,
    pub issuer: String,
    pub claim_commitment: String,
    pub revoked: bool,
}

#[derive(Debug, Default)]
pub struct ZkCredentialRegistry {
    credentials: BTreeMap<String, ZkCredential>,
}

impl ZkCredentialRegistry {
    pub fn issue(
        &mut self,
        credential_id: &str,
        issuer: &str,
        claim_commitment: &str,
    ) -> Result<(), ModuleError> {
        require_non_empty(credential_id, "credential_id")?;
        require_non_empty(issuer, "issuer")?;
        require_non_empty(claim_commitment, "claim_commitment")?;
        if self.credentials.contains_key(credential_id) {
            return Err(ModuleError::AlreadyExists("Credential already exists".into()));
        }
        self.credentials.insert(
            credential_id.to_string(),
            ZkCredential {
                credential_id: credential_id.to_string(),
                issuer: issuer.to_string(),
                claim_commitment: claim_commitment.to_string(),
                revoked: false,
            },
        );
        Ok(())
    }

    pub fn revoke(&mut self, credential_id: &str) -> Result<(), ModuleError> {
        let cred = self
            .credentials
            .get_mut(credential_id)
            .ok_or_else(|| ModuleError::NotFound("Credential not found".into()))?;
        cred.revoked = true;
        Ok(())
    }

    pub fn is_active(&self, credential_id: &str) -> bool {
        self.credentials
            .get(credential_id)
            .map(|c| !c.revoked)
            .unwrap_or(false)
    }
}

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const ZK_CREDENTIALS_KIT_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "ownerId", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "referenceKey", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "proofSystem", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "credentialTTLDays", field_type: "integer", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "subjectId", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: true },
    FieldSchema { name: "attestationHash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "expiresAt", field_type: "datetime", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "createdAt", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "updatedAt", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

pub const ZK_CREDENTIALS_EVENT_SCHEMA: &[FieldSchema] = &[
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
    fn issues_and_revokes_zk_credentials() {
        let mut reg = ZkCredentialRegistry::default();
        reg.issue("cred_1", "gov_issuer", "0xhash").unwrap();
        assert!(reg.is_active("cred_1"));
        assert!(reg.issue("cred_1", "gov_issuer", "0xhash").is_err());
        reg.revoke("cred_1").unwrap();
        assert!(!reg.is_active("cred_1"));
    }

    #[test]
    fn keeps_zk_subject_in_db_and_commitment_on_chain() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "zk-1".into());
        row.insert("subjectId".into(), "raw-identity".into());
        row.insert("attestationHash".into(), "0xcommit1".into());
        let (on_chain, local_db) = route_storage(ZK_CREDENTIALS_KIT_SCHEMA, &row);
        assert_eq!(on_chain.get("attestationHash").map(String::as_str), Some("0xcommit1"));
        assert!(!on_chain.contains_key("subjectId"));
        assert_eq!(local_db.get("attestationHash").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert!(sql_ddl("zk_credentials", ZK_CREDENTIALS_KIT_SCHEMA).contains("DEFAULT 'stored_on_chain'"));
    }
}
