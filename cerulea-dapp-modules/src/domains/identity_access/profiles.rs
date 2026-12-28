use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "profiles",
    title: "User Profiles",
    raw_category: "identity-access",
    domain: DappDomain::IdentityAccess,
    division: None,
    blurb: "Public profiles with avatars and basic metadata.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Profile"];

/// Builds the Blueprint fragment contributed by profiles.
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
pub struct UserProfile {
    pub account_id: String,
    pub handle: String,
    pub display_name: String,
    pub avatar_uri: Option<String>,
}

#[derive(Debug, Default)]
pub struct ProfilesState {
    by_account: BTreeMap<String, UserProfile>,
    handle_owner: BTreeMap<String, String>,
}

impl ProfilesState {
    pub fn upsert(
        &mut self,
        account_id: &str,
        handle: &str,
        display_name: &str,
        avatar_uri: Option<String>,
    ) -> Result<(), ModuleError> {
        require_non_empty(account_id, "account_id")?;
        require_non_empty(handle, "handle")?;
        require_non_empty(display_name, "display_name")?;
        let norm_handle = handle.trim().to_lowercase();
        if let Some(existing_owner) = self.handle_owner.get(&norm_handle) {
            if existing_owner != account_id {
                return Err(ModuleError::AlreadyExists(format!("Handle '{norm_handle}' is taken")));
            }
        }
        if let Some(old) = self.by_account.get(account_id) {
            if old.handle != norm_handle {
                self.handle_owner.remove(&old.handle);
            }
        }
        self.handle_owner.insert(norm_handle.clone(), account_id.to_string());
        self.by_account.insert(
            account_id.to_string(),
            UserProfile {
                account_id: account_id.to_string(),
                handle: norm_handle,
                display_name: display_name.to_string(),
                avatar_uri,
            },
        );
        Ok(())
    }

    pub fn get(&self, account_id: &str) -> Option<&UserProfile> {
        self.by_account.get(account_id)
    }

    pub fn resolve_handle(&self, handle: &str) -> Option<&str> {
        self.handle_owner
            .get(&handle.trim().to_lowercase())
            .map(|s| s.as_str())
    }
}

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

/// Canonical `Profile` schema matching Step 3 Data Schema (all fields off-chain DB).
pub const PROFILES_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "userId", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "displayName", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "avatarUrl", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "bio", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "links", field_type: "json", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "updatedAt", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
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
    fn enforces_unique_handles_on_upsert() {
        let mut profiles = ProfilesState::default();
        profiles.upsert("a1", "Alice", "Alice A", None).unwrap();
        assert_eq!(profiles.resolve_handle("alice"), Some("a1"));
        assert!(profiles.upsert("a2", "ALICE", "Alice B", None).is_err());
        profiles.upsert("a1", "alice_new", "Alice A", None).unwrap();
        assert_eq!(profiles.resolve_handle("alice"), None);
        assert_eq!(profiles.resolve_handle("alice_new"), Some("a1"));
    }

    #[test]
    fn keeps_all_profile_fields_off_chain_in_sql_db() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "p-1".into());
        row.insert("userId".into(), "u-1".into());
        row.insert("displayName".into(), "Alice".into());
        let (on_chain, local_db) = route_storage(PROFILES_SCHEMA, &row);
        assert!(on_chain.is_empty());
        assert_eq!(local_db.get("displayName").map(String::as_str), Some("Alice"));
        assert!(sql_ddl("profiles", PROFILES_SCHEMA).contains("displayName TEXT NOT NULL"));
    }
}
