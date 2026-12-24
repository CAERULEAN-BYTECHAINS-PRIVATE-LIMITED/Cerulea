use std::collections::BTreeSet;

use super::handlers::{RbacState, SessionKey, WalletAuthState};
use super::MODULES;

#[test]
fn identity_access_registry_is_non_empty_and_unique() {
    let ids: BTreeSet<&str> = MODULES.iter().map(|m| m.id).collect();
    assert_eq!(ids.len(), MODULES.len());
    assert!(ids.contains("wallet-auth"));
    assert!(ids.contains("session-keys"));
    assert!(ids.contains("rbac"));
}

#[test]
fn wallet_auth_challenge_round_trips_once() {
    let mut auth = WalletAuthState::default();
    auth.issue_challenge("n1", "0xABC", 100).unwrap();
    assert!(auth.consume_challenge("n1", "0xabc", 50).is_ok());
    assert!(auth.consume_challenge("n1", "0xabc", 60).is_err());
}

#[test]
fn session_key_and_rbac_enforce_limits() {
    let mut key = SessionKey {
        scopes: BTreeSet::from(["erc20:transfer".to_string()]),
        spend_limit: 100,
        spent: 0,
        expires_at: 200,
        revoked: false,
    };
    assert_eq!(key.authorize("erc20:transfer", 40, 100).unwrap(), 60);
    assert!(key.authorize("erc20:transfer", 70, 100).is_err());

    let mut rbac = RbacState::default();
    rbac.define_role("admin", &["write"]).unwrap();
    rbac.assign_role("alice", "admin").unwrap();
    assert!(rbac.check("alice", "write"));
    assert!(!rbac.check("bob", "write"));
}
