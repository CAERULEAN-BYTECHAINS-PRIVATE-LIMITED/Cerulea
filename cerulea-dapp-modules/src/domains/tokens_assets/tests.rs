use std::collections::BTreeSet;

use super::handlers::{Erc20Ledger, Erc4626Vault, Erc721Registry};
use super::MODULES;

#[test]
fn tokens_assets_registry_and_standards_work() {
    let ids: BTreeSet<&str> = MODULES.iter().map(|m| m.id).collect();
    assert_eq!(ids.len(), MODULES.len());
    for req in ["erc20", "erc721", "erc1155", "erc4626"] {
        assert!(ids.contains(req));
    }

    let mut token = Erc20Ledger::default();
    token.mint("alice", 100).unwrap();
    token.transfer("alice", "bob", 40).unwrap();
    token.burn("bob", 10).unwrap();
    assert_eq!(token.balance_of("alice"), 60);
    assert_eq!(token.balance_of("bob"), 30);
    assert_eq!(token.total_supply, 90);

    let mut nft = Erc721Registry::default();
    nft.mint("t1", "alice").unwrap();
    nft.transfer("t1", "alice", "bob").unwrap();
    assert_eq!(nft.owner_of("t1"), Some("bob"));

    let mut vault = Erc4626Vault::default();
    assert_eq!(vault.deposit("alice", 200).unwrap(), 200);
    assert_eq!(vault.redeem("alice", 50).unwrap(), 50);
    assert_eq!(vault.total_assets, 150);
}
