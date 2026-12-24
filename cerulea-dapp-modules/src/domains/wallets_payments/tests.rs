use std::collections::BTreeSet;

use super::handlers::{apply_coupon_discount, RelayerQuotaState};
use super::MODULES;

#[test]
fn wallets_payments_registry_and_relayer_work() {
    let ids: BTreeSet<&str> = MODULES.iter().map(|m| m.id).collect();
    assert_eq!(ids.len(), MODULES.len());
    assert!(ids.contains("gasless-relayer"));

    let mut relayer = RelayerQuotaState::default();
    relayer.set_quota("alice", 1);
    assert_eq!(relayer.relay("alice", "n1").unwrap(), 0);
    assert!(relayer.relay("alice", "n1").is_err());
    assert!(relayer.relay("alice", "n2").is_err());
    assert_eq!(apply_coupon_discount(200, 25).unwrap(), 150);
}
