use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "fraud-rules",
    title: "Fraud Rules",
    raw_category: "compliance-safety",
    domain: DappDomain::ComplianceSecurityOps,
    division: None,
    blurb: "Heuristics and velocity checks for abuse.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by fraud-rules.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use crate::types::ModuleError;

/// Velocity rule engine rejecting excessive action bursts inside a rolling window.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VelocityRuleEngine {
    max_actions: usize,
    window_secs: u64,
    events: BTreeMap<String, Vec<u64>>,
}

impl VelocityRuleEngine {
    pub fn new(max_actions: usize, window_secs: u64) -> Result<Self, ModuleError> {
        if max_actions == 0 || window_secs == 0 {
            return Err(ModuleError::InvalidInput("max_actions and window_secs must be > 0.".into()));
        }
        Ok(Self { max_actions, window_secs, events: BTreeMap::new() })
    }

    pub fn allow(&mut self, actor: &str, now: u64) -> bool {
        let list = self.events.entry(actor.to_string()).or_default();
        list.retain(|&ts| now.saturating_sub(ts) <= self.window_secs);
        if list.len() >= self.max_actions { return false; }
        list.push(now);
        true
    }
}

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
    fn blocks_velocity_bursts_inside_window() {
        let mut vr = VelocityRuleEngine::new(2, 60).unwrap();
        assert!(vr.allow("alice", 10));
        assert!(vr.allow("alice", 20));
        assert!(!vr.allow("alice", 30));
        assert!(vr.allow("alice", 80));
    }
}
