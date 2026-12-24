use std::collections::BTreeSet;

use super::handlers::EventBus;
use super::MODULES;

#[test]
fn data_logic_storage_registry_and_event_bus_work() {
    let ids: BTreeSet<&str> = MODULES.iter().map(|m| m.id).collect();
    assert_eq!(ids.len(), MODULES.len());

    let mut bus = EventBus::default();
    assert_eq!(bus.publish("transfer", "ok").unwrap(), 1);
    assert_eq!(bus.events("transfer").len(), 1);
}
