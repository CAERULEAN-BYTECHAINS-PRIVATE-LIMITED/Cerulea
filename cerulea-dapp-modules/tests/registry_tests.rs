use std::collections::{BTreeMap, BTreeSet};

use cerulea_dapp_modules::{
    all_modules, find_module, modules_by_domain, resolve_closure, validate_module_params,
    DappDomain,
};

#[test]
fn registers_all_191_distinct_dapp_modules() {
    let all = all_modules();
    assert_eq!(all.len(), 191);

    let unique: BTreeSet<&str> = all.iter().map(|m| m.id).collect();
    assert_eq!(unique.len(), 191);

    let sum_by_domain: usize = DappDomain::ALL
        .iter()
        .map(|d| modules_by_domain(*d).len())
        .sum();
    assert_eq!(sum_by_domain, 191);
}

#[test]
fn resolves_dependencies_with_no_cycles_for_core_dapp_modules() {
    let closure = resolve_closure(&[
        "wallet-auth",
        "profiles",
        "erc20",
        "notifications",
        "analytics",
        "audit-logs",
        "rate-limit",
    ]);
    assert!(closure.cycles.is_empty());
    assert!(closure.ordered.contains(&"erc20".to_string()));
    assert!(closure.ordered.contains(&"wallet-auth".to_string()));
}

#[test]
fn validates_required_parameters() {
    let spec = find_module("erc20").expect("erc20 must exist");
    let mut params = BTreeMap::new();
    params.insert("name".to_string(), "Cerulea".to_string());
    params.insert("symbol".to_string(), "CRL".to_string());
    assert!(validate_module_params(spec, &params, &["name", "symbol"]).is_ok());
    assert!(validate_module_params(spec, &params, &["decimals"]).is_err());
}
