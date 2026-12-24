use std::collections::BTreeSet;

use super::handlers::{AnalyticsCounters, AuditTrail, RateLimiter};
use super::MODULES;

#[test]
fn compliance_security_ops_registry_and_controls_work() {
    let ids: BTreeSet<&str> = MODULES.iter().map(|m| m.id).collect();
    assert_eq!(ids.len(), MODULES.len());

    let mut rl = RateLimiter::default();
    assert!(rl.check("k1", 1, 10, 60));
    assert!(!rl.check("k1", 1, 20, 60));
    assert!(rl.check("k1", 1, 71, 60));

    let mut audit = AuditTrail::default();
    assert_eq!(audit.append("alice", "deploy").unwrap(), 1);

    let mut analytics = AnalyticsCounters::default();
    assert_eq!(analytics.increment("tx"), 1);
    assert_eq!(analytics.get("tx"), 1);
}
