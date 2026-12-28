use std::collections::BTreeMap;

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "wallet-auth",
    title: "Wallet Authentication",
    raw_category: "identity-access",
    domain: DappDomain::IdentityAccess,
    division: None,
    blurb: "Sign in with a crypto wallet; optional server session.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["User", "Session"];

pub const ACTIONS: &[&str] = &[
    "issue_challenge",
    "sign_in_with_wallet",
    "validate_session",
    "revoke_session",
    "update_email",
    "set_user_status",
];

/// Storage tier declared for each field in Step 3 Data Schema.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FieldStorage {
    Database,
    OnChain,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FieldSchema {
    pub name: &'static str,
    pub field_type: &'static str,
    pub storage: FieldStorage,
    pub required: bool,
    pub unique: bool,
    pub private: bool,
    pub default_value: Option<&'static str>,
}

/// Canonical `User` entity schema (matches Step 3 Data Schema verbatim).
pub const USER_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false, default_value: None },
    FieldSchema { name: "address", field_type: "address", storage: FieldStorage::OnChain, required: true, unique: false, private: false, default_value: None },
    FieldSchema { name: "email", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true, default_value: None },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: false, default_value: None },
    FieldSchema { name: "createdAt", field_type: "datetime", storage: FieldStorage::Database, required: false, unique: false, private: false, default_value: Some("now()") },
    FieldSchema { name: "updatedAt", field_type: "datetime", storage: FieldStorage::Database, required: false, unique: false, private: false, default_value: Some("now()") },
];

/// Canonical `Session` entity schema (matches Step 3 Data Schema verbatim).
pub const SESSION_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false, default_value: None },
    FieldSchema { name: "userId", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: false, private: false, default_value: None },
    FieldSchema { name: "nonce", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false, default_value: None },
    FieldSchema { name: "expiresAt", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false, default_value: None },
    FieldSchema { name: "createdAt", field_type: "datetime", storage: FieldStorage::Database, required: false, unique: false, private: false, default_value: Some("now()") },
];

/// Allowed lifecycle states for `User.status`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WalletUserStatus {
    Active,
    Disabled,
}

impl WalletUserStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Active => "active",
            Self::Disabled => "disabled",
        }
    }
}

/// Full `User` record with on-chain `address` commitment and private DB fields.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WalletUser {
    pub id: String,
    /// Anchored on-chain (FieldStorage::OnChain).
    pub address: String,
    /// Deterministic SHA-256 commitment of the lowercased on-chain address.
    pub on_chain_address_hash: String,
    /// Private database-only field (never emitted in on-chain projection).
    pub email: Option<String>,
    pub status: WalletUserStatus,
    pub created_at: u64,
    pub updated_at: u64,
}

/// Public on-chain projection for `User`: exposes only anchored `address` data.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OnChainUserAnchor {
    pub id: String,
    pub address: String,
    pub address_hash: String,
}

/// Full `Session` record linked to `User.id`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WalletSession {
    pub id: String,
    pub user_id: String,
    pub nonce: String,
    pub expires_at: u64,
    pub created_at: u64,
    pub revoked: bool,
}

/// End-to-end `wallet-auth` engine managing challenges, `User`, and `Session`.
#[derive(Debug, Default)]
pub struct WalletAuthEngine {
    challenges: WalletAuthState,
    users_by_id: BTreeMap<String, WalletUser>,
    user_id_by_address: BTreeMap<String, String>,
    sessions_by_id: BTreeMap<String, WalletSession>,
}

impl WalletAuthEngine {
    pub fn issue_challenge(
        &mut self,
        nonce: &str,
        address: &str,
        expires_at: u64,
    ) -> Result<(), ModuleError> {
        self.challenges.issue_challenge(nonce, address, expires_at)
    }

    #[allow(clippy::too_many_arguments)]
    pub fn verify_and_sign_in(
        &mut self,
        user_id: &str,
        session_id: &str,
        nonce: &str,
        address: &str,
        email: Option<&str>,
        now: u64,
        session_ttl_secs: u64,
    ) -> Result<(WalletUser, WalletSession), ModuleError> {
        require_non_empty(user_id, "user_id")?;
        require_non_empty(session_id, "session_id")?;
        if session_ttl_secs == 0 {
            return Err(ModuleError::InvalidInput(
                "session_ttl_secs must be greater than zero".into(),
            ));
        }
        if self.sessions_by_id.contains_key(session_id) {
            return Err(ModuleError::AlreadyExists(
                "session already exists".into(),
            ));
        }

        // Consumes challenge once, checking address match and expiry.
        self.challenges.consume_challenge(nonce, address, now)?;

        let normalized_addr = address.trim().to_lowercase();
        let resolved_user_id = if let Some(existing_id) = self.user_id_by_address.get(&normalized_addr) {
            existing_id.clone()
        } else {
            let user = WalletUser {
                id: user_id.to_string(),
                address: normalized_addr.clone(),
                on_chain_address_hash: sha256_hex(normalized_addr.as_bytes()),
                email: email.map(|e| e.trim().to_string()),
                status: WalletUserStatus::Active,
                created_at: now,
                updated_at: now,
            };
            self.user_id_by_address.insert(normalized_addr, user_id.to_string());
            self.users_by_id.insert(user_id.to_string(), user);
            user_id.to_string()
        };

        let user = self
            .users_by_id
            .get(&resolved_user_id)
            .ok_or_else(|| ModuleError::NotFound("User not found".into()))?;
        if user.status == WalletUserStatus::Disabled {
            return Err(ModuleError::Unauthorized("User account is disabled".into()));
        }

        let session = WalletSession {
            id: session_id.to_string(),
            user_id: resolved_user_id,
            nonce: nonce.to_string(),
            expires_at: now.saturating_add(session_ttl_secs),
            created_at: now,
            revoked: false,
        };
        self.sessions_by_id.insert(session_id.to_string(), session.clone());
        Ok((user.clone(), session))
    }

    pub fn validate_session(&self, session_id: &str, now: u64) -> Result<WalletSession, ModuleError> {
        let session = self
            .sessions_by_id
            .get(session_id)
            .ok_or_else(|| ModuleError::NotFound("Session not found".into()))?;
        if session.revoked {
            return Err(ModuleError::Unauthorized("Session revoked".into()));
        }
        if now > session.expires_at {
            return Err(ModuleError::Expired("Session expired".into()));
        }
        let user = self
            .users_by_id
            .get(&session.user_id)
            .ok_or_else(|| ModuleError::NotFound("User not found".into()))?;
        if user.status == WalletUserStatus::Disabled {
            return Err(ModuleError::Unauthorized("User account is disabled".into()));
        }
        Ok(session.clone())
    }

    pub fn revoke_session(&mut self, session_id: &str) -> Result<(), ModuleError> {
        let session = self
            .sessions_by_id
            .get_mut(session_id)
            .ok_or_else(|| ModuleError::NotFound("Session not found".into()))?;
        session.revoked = true;
        Ok(())
    }

    pub fn update_email(
        &mut self,
        user_id: &str,
        email: Option<&str>,
        now: u64,
    ) -> Result<WalletUser, ModuleError> {
        let user = self
            .users_by_id
            .get_mut(user_id)
            .ok_or_else(|| ModuleError::NotFound("User not found".into()))?;
        user.email = email.map(|e| e.trim().to_string());
        user.updated_at = now;
        Ok(user.clone())
    }

    pub fn set_user_status(
        &mut self,
        user_id: &str,
        status: WalletUserStatus,
        now: u64,
    ) -> Result<WalletUser, ModuleError> {
        let user = self
            .users_by_id
            .get_mut(user_id)
            .ok_or_else(|| ModuleError::NotFound("User not found".into()))?;
        user.status = status;
        user.updated_at = now;
        Ok(user.clone())
    }

    /// Returns only on-chain anchored fields (`address` + SHA-256 hash), omitting private `email`.
    pub fn on_chain_users(&self) -> Vec<OnChainUserAnchor> {
        self.users_by_id
            .values()
            .map(|u| OnChainUserAnchor {
                id: u.id.clone(),
                address: u.address.clone(),
                address_hash: u.on_chain_address_hash.clone(),
            })
            .collect()
    }
}

/// Builds the Blueprint fragment contributed by wallet-auth.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

pub use super::handlers::WalletAuthState;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::IdentityAccess);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
        assert_eq!(frag.action_names.len(), ACTIONS.len());
    }

    #[test]
    fn challenge_lifecycle_works() {
        let mut state = WalletAuthState::default();
        state.issue_challenge("nonce_1", "0xABCD", 100).unwrap();
        assert!(state.consume_challenge("nonce_1", "0xabcd", 50).is_ok());
        assert!(state.consume_challenge("nonce_1", "0xabcd", 60).is_err());
    }

    #[test]
    fn schema_marks_address_on_chain_and_email_private_db() {
        let addr = USER_SCHEMA.iter().find(|f| f.name == "address").unwrap();
        assert_eq!(addr.storage, FieldStorage::OnChain);
        assert!(addr.required);

        let email = USER_SCHEMA.iter().find(|f| f.name == "email").unwrap();
        assert_eq!(email.storage, FieldStorage::Database);
        assert!(email.private);

        assert_eq!(SESSION_SCHEMA.len(), 5);
    }

    #[test]
    fn end_to_end_user_session_and_on_chain_anchor_work() {
        let mut engine = WalletAuthEngine::default();
        engine.issue_challenge("n1", "0xAbCd", 100).unwrap();

        let (user, session) = engine
            .verify_and_sign_in("u1", "s1", "n1", "0xabcd", Some("alice@example.com"), 50, 300)
            .unwrap();
        assert_eq!(user.address, "0xabcd");
        assert_eq!(user.status, WalletUserStatus::Active);
        assert_eq!(user.email.as_deref(), Some("alice@example.com"));
        assert_eq!(session.user_id, "u1");
        assert_eq!(session.expires_at, 350);

        // Replay must fail.
        assert!(engine
            .verify_and_sign_in("u1", "s2", "n1", "0xabcd", None, 60, 300)
            .is_err());

        // On-chain projection carries address + hash, never private email.
        let anchors = engine.on_chain_users();
        assert_eq!(anchors.len(), 1);
        assert_eq!(anchors[0].address, "0xabcd");
        assert_eq!(anchors[0].address_hash.len(), 64);

        // Session valid before expiry, rejected after revoke.
        assert!(engine.validate_session("s1", 100).is_ok());
        assert!(engine.validate_session("s1", 400).is_err());
        engine.revoke_session("s1").unwrap();
        assert!(engine.validate_session("s1", 100).is_err());

        // Email update bumps updatedAt; disabled account blocks new sign-in.
        let updated = engine.update_email("u1", Some("new@example.com"), 120).unwrap();
        assert_eq!(updated.updated_at, 120);
        engine.set_user_status("u1", WalletUserStatus::Disabled, 130).unwrap();
        engine.issue_challenge("n2", "0xabcd", 500).unwrap();
        assert!(engine
            .verify_and_sign_in("u1", "s3", "n2", "0xabcd", None, 200, 300)
            .is_err());
    }
}
