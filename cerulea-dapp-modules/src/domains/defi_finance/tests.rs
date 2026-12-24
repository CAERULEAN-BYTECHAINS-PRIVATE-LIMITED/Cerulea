use std::collections::BTreeSet;

use super::handlers::constant_product_quote;
use super::MODULES;

#[test]
fn defi_finance_registry_and_amm_quote_work() {
    let ids: BTreeSet<&str> = MODULES.iter().map(|m| m.id).collect();
    assert_eq!(ids.len(), MODULES.len());
    let out = constant_product_quote(100_000, 100_000, 1_000, 30).unwrap();
    assert!(out > 980 && out < 1_000);
    assert!(constant_product_quote(0, 100_000, 1_000, 30).is_err());
}
