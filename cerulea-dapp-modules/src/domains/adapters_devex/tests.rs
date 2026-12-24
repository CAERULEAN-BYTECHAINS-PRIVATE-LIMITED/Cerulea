use std::collections::BTreeSet;

use super::handlers::validate_adapter_endpoint;
use super::MODULES;

#[test]
fn adapters_devex_registry_and_endpoint_check_work() {
    let ids: BTreeSet<&str> = MODULES.iter().map(|m| m.id).collect();
    assert_eq!(ids.len(), MODULES.len());
    assert!(validate_adapter_endpoint("stripe", "https://api.stripe.com").is_ok());
    assert!(validate_adapter_endpoint("stripe", "http://insecure.local").is_err());
}
