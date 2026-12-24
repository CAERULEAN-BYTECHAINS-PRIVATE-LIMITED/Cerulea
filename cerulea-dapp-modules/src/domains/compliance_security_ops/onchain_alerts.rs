use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "onchain-alerts",
    title: "Onchain Alerts",
    raw_category: "analytics-obs",
    domain: DappDomain::ComplianceSecurityOps,
    division: Some("dapps"),
    blurb: "Provides Onchain Alerts records for Analytics Dashboard dApp.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Onchain Alerts"];

/// Builds the Blueprint fragment contributed by onchain-alerts.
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
use crate::validator::require_non_empty;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AlertRule {
    pub rule_id: String,
    pub event_name: String,
    pub min_value: u128,
}

/// On-chain alert rule evaluator returning triggered alert rule ids.
#[derive(Debug, Default)]
pub struct OnchainAlertsEngine {
    rules: BTreeMap<String, AlertRule>,
}

impl OnchainAlertsEngine {
    pub fn add_rule(&mut self, rule_id: &str, event_name: &str, min_value: u128) -> Result<(), ModuleError> {
        require_non_empty(rule_id, "rule_id")?;
        require_non_empty(event_name, "event_name")?;
        self.rules.insert(rule_id.to_string(), AlertRule { rule_id: rule_id.to_string(), event_name: event_name.to_string(), min_value });
        Ok(())
    }

    pub fn evaluate(&self, event_name: &str, value: u128) -> Vec<&str> {
        self.rules
            .values()
            .filter(|r| r.event_name == event_name && value >= r.min_value)
            .map(|r| r.rule_id.as_str())
            .collect()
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
    fn triggers_matching_onchain_alert_rules() {
        let mut alerts = OnchainAlertsEngine::default();
        alerts.add_rule("whale", "Transfer", 10_000).unwrap();
        assert!(alerts.evaluate("Transfer", 500).is_empty());
        assert_eq!(alerts.evaluate("Transfer", 15_000), vec!["whale"]);
    }
}
