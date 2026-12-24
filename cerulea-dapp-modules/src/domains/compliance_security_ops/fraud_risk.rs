use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "fraud-risk",
    title: "Fraud & Risk Engine",
    raw_category: "Compliance & Safety",
    domain: DappDomain::ComplianceSecurityOps,
    division: None,
    blurb: "Risk scores and rules for payments and actions.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by fraud-risk.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RiskTier { Low, Medium, High }

/// Computes a bounded risk score (0..=100) from real behavioral signals.
pub fn score_risk(new_account: bool, failed_attempts: u8, amount_over_limit: bool, proxy_ip: bool) -> (u8, RiskTier) {
    let mut score: u8 = 0;
    if new_account { score = score.saturating_add(20); }
    score = score.saturating_add(failed_attempts.saturating_mul(10).min(40));
    if amount_over_limit { score = score.saturating_add(30); }
    if proxy_ip { score = score.saturating_add(15); }
    let capped = score.min(100);
    let tier = if capped >= 70 { RiskTier::High } else if capped >= 35 { RiskTier::Medium } else { RiskTier::Low };
    (capped, tier)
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
    fn scores_and_classifies_risk_tiers() {
        assert_eq!(score_risk(false, 0, false, false), (0, RiskTier::Low));
        assert_eq!(score_risk(true, 2, false, false), (40, RiskTier::Medium));
        assert_eq!(score_risk(true, 3, true, true).1, RiskTier::High);
    }
}
