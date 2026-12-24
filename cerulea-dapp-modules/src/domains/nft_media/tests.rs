use std::collections::BTreeSet;

use super::handlers::calculate_royalty;
use super::MODULES;

#[test]
fn nft_media_registry_and_royalty_work() {
    let ids: BTreeSet<&str> = MODULES.iter().map(|m| m.id).collect();
    assert_eq!(ids.len(), MODULES.len());
    assert_eq!(calculate_royalty(1_000, 500).unwrap(), 50);
    assert!(calculate_royalty(1_000, 12_000).is_err());
}
