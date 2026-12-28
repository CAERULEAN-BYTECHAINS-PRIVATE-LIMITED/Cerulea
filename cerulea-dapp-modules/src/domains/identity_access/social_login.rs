use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "social-login",
    title: "Social Login",
    raw_category: "identity-access",
    domain: DappDomain::IdentityAccess,
    division: None,
    blurb: "Web2 sign-in with optional custodial wallet.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by social-login.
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

#[derive(Debug, Default)]
pub struct SocialLoginState {
    links: BTreeMap<(String, String), String>,
}

impl SocialLoginState {
    pub fn link_provider(
        &mut self,
        provider: &str,
        subject: &str,
        account_id: &str,
    ) -> Result<(), ModuleError> {
        require_non_empty(provider, "provider")?;
        require_non_empty(subject, "subject")?;
        require_non_empty(account_id, "account_id")?;
        let key = (provider.to_lowercase(), subject.to_string());
        if self.links.contains_key(&key) {
            return Err(ModuleError::AlreadyExists("Provider identity already linked".into()));
        }
        self.links.insert(key, account_id.to_string());
        Ok(())
    }

    pub fn resolve(&self, provider: &str, subject: &str) -> Option<&str> {
        self.links
            .get(&(provider.to_lowercase(), subject.to_string()))
            .map(|s| s.as_str())
    }

    pub fn unlink(&mut self, provider: &str, subject: &str) -> Result<(), ModuleError> {
        self.links
            .remove(&(provider.to_lowercase(), subject.to_string()))
            .map(|_| ())
            .ok_or_else(|| ModuleError::NotFound("Provider link not found".into()))
    }
}

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const SOCIAL_LOGIN_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "ownerId", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "referenceKey", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "providers", field_type: "json", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "custodial", field_type: "boolean", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "subjectId", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: true },
    FieldSchema { name: "attestationHash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "expiresAt", field_type: "datetime", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "createdAt", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "updatedAt", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

pub const SOCIAL_LOGIN_EVENT_SCHEMA: &[FieldSchema] = &[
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
    fn links_resolves_and_unlinks_social_identities() {
        let mut state = SocialLoginState::default();
        state.link_provider("google", "sub_123", "acct_1").unwrap();
        assert_eq!(state.resolve("Google", "sub_123"), Some("acct_1"));
        assert!(state.link_provider("google", "sub_123", "acct_2").is_err());
        state.unlink("google", "sub_123").unwrap();
        assert_eq!(state.resolve("google", "sub_123"), None);
    }

    #[test]
    fn keeps_subject_private_in_db_and_hash_on_chain() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "sl-1".into());
        row.insert("subjectId".into(), "oauth-sub-secret".into());
        row.insert("attestationHash".into(), "0xatt1".into());
        let (on_chain, local_db) = route_storage(SOCIAL_LOGIN_SCHEMA, &row);
        assert_eq!(on_chain.get("attestationHash").map(String::as_str), Some("0xatt1"));
        assert!(!on_chain.contains_key("subjectId"));
        assert_eq!(local_db.get("attestationHash").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert_eq!(local_db.get("subjectId").map(String::as_str), Some("oauth-sub-secret"));
        assert!(sql_ddl("social_login", SOCIAL_LOGIN_SCHEMA).contains("DEFAULT 'stored_on_chain'"));
    }
}
