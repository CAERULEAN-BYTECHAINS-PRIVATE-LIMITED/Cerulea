use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "rate-limit",
    title: "Rate Limit",
    raw_category: "compliance-safety",
    domain: DappDomain::ComplianceSecurityOps,
    division: None,
    blurb: "Per-user and per-route quotas and throttles.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["RateLimit"];

/// Builds the Blueprint fragment contributed by rate-limit.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

pub use super::handlers::RateLimiter;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::ComplianceSecurityOps);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn enforces_fixed_window_rate_limit_and_reset() {
        let mut rl = RateLimiter::default();
        assert!(rl.check("user_1", 2, 10, 60));
        assert!(rl.check("user_1", 2, 20, 60));
        assert!(!rl.check("user_1", 2, 30, 60));
        assert!(rl.check("user_1", 2, 71, 60));
    }
}
