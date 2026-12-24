use std::collections::BTreeSet;

use super::handlers::ConsentLedger;
use super::MODULES;

#[test]
fn sector_dapps_registry_and_consent_work() {
    let ids: BTreeSet<&str> = MODULES.iter().map(|m| m.id).collect();
    assert_eq!(ids.len(), MODULES.len());

    let mut consent = ConsentLedger::default();
    consent.set_consent("p1", "clinic_a", true).unwrap();
    assert!(consent.is_granted("p1", "clinic_a"));
    consent.set_consent("p1", "clinic_a", false).unwrap();
    assert!(!consent.is_granted("p1", "clinic_a"));
}
