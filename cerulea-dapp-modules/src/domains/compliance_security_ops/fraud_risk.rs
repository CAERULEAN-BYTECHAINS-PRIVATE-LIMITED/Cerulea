use std::collections::BTreeMap;

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};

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
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub const ACTIONS: &[&str] = &[
    "register_rule",
    "set_rule_enabled",
    "evaluate_action",
    "resolve_alert",
    "get_assessment",
    "list_alerts",
];

/// Builds the Blueprint fragment contributed by fraud-risk.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RiskTier {
    Low,
    Medium,
    High,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RiskDecision {
    Allow,
    Review,
    Block,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RiskSignals {
    pub new_account: bool,
    pub failed_attempts: u8,
    pub amount_over_limit: bool,
    pub proxy_ip: bool,
    pub amount: u128,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RiskRule {
    pub id: String,
    pub name: String,
    pub max_amount: Option<u128>,
    pub block_proxy_ip: bool,
    pub weight: u8,
    pub enabled: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RiskAssessment {
    pub id: String,
    pub subject_id: String,
    pub score: u8,
    pub tier: RiskTier,
    pub decision: RiskDecision,
    pub triggered_rules: Vec<String>,
    pub assessment_hash: String,
    pub resolved: bool,
    pub resolution_note: Option<String>,
    pub evaluated_at: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RiskEvent {
    pub id: u64,
    pub record_id: String,
    pub actor_id: String,
    pub action: String,
    pub details: String,
    pub recorded_at: u64,
}

/// Computes a bounded risk score (0..=100) from real behavioral signals.
pub fn score_risk(new_account: bool, failed_attempts: u8, amount_over_limit: bool, proxy_ip: bool) -> (u8, RiskTier) {
    let mut score: u8 = 0;
    if new_account {
        score = score.saturating_add(20);
    }
    score = score.saturating_add(failed_attempts.saturating_mul(10).min(40));
    if amount_over_limit {
        score = score.saturating_add(30);
    }
    if proxy_ip {
        score = score.saturating_add(15);
    }
    let capped = score.min(100);
    let tier = if capped >= 70 {
        RiskTier::High
    } else if capped >= 35 {
        RiskTier::Medium
    } else {
        RiskTier::Low
    };
    (capped, tier)
}

/// Stateful fraud and risk evaluation engine with configurable rules and alert resolution.
#[derive(Debug, Default)]
pub struct FraudRiskEngine {
    rules: BTreeMap<String, RiskRule>,
    assessments: BTreeMap<String, RiskAssessment>,
    events: Vec<RiskEvent>,
    next_event_id: u64,
}

impl FraudRiskEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn register_rule(&mut self, rule: RiskRule, actor_id: &str, now: u64) -> Result<(), ModuleError> {
        let id = rule.id.trim();
        if id.is_empty() || rule.name.trim().is_empty() {
            return Err(ModuleError::InvalidInput("Rule id and name are required.".into()));
        }
        if self.rules.contains_key(id) {
            return Err(ModuleError::AlreadyExists(format!("Rule '{id}' already exists.")));
        }
        let key = id.to_string();
        self.rules.insert(key.clone(), rule);
        self.record_event(&key, actor_id, "rule_registered", "enabled", now);
        Ok(())
    }

    pub fn set_rule_enabled(
        &mut self,
        rule_id: &str,
        enabled: bool,
        actor_id: &str,
        now: u64,
    ) -> Result<(), ModuleError> {
        let rule = self
            .rules
            .get_mut(rule_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Rule '{rule_id}' not found.")))?;
        rule.enabled = enabled;
        self.record_event(
            rule_id,
            actor_id,
            "rule_toggled",
            if enabled { "enabled" } else { "disabled" },
            now,
        );
        Ok(())
    }

    pub fn evaluate_action(
        &mut self,
        assessment_id: &str,
        subject_id: &str,
        signals: &RiskSignals,
        now: u64,
    ) -> Result<RiskAssessment, ModuleError> {
        if assessment_id.trim().is_empty() || subject_id.trim().is_empty() {
            return Err(ModuleError::InvalidInput("Assessment id and subject_id are required.".into()));
        }
        if self.assessments.contains_key(assessment_id) {
            return Err(ModuleError::AlreadyExists(format!(
                "Assessment '{assessment_id}' already exists."
            )));
        }
        let (mut score, _) = score_risk(
            signals.new_account,
            signals.failed_attempts,
            signals.amount_over_limit,
            signals.proxy_ip,
        );
        let mut triggered = Vec::new();
        for rule in self.rules.values() {
            if !rule.enabled {
                continue;
            }
            let amount_hit = rule.max_amount.map(|m| signals.amount > m).unwrap_or(false);
            let proxy_hit = rule.block_proxy_ip && signals.proxy_ip;
            if amount_hit || proxy_hit {
                score = score.saturating_add(rule.weight).min(100);
                triggered.push(rule.id.clone());
            }
        }
        let tier = if score >= 70 {
            RiskTier::High
        } else if score >= 35 {
            RiskTier::Medium
        } else {
            RiskTier::Low
        };
        let decision = match tier {
            RiskTier::High => RiskDecision::Block,
            RiskTier::Medium => RiskDecision::Review,
            RiskTier::Low => RiskDecision::Allow,
        };
        let canonical = format!(
            "{assessment_id}|{subject_id}|{score}|{:?}|{:?}|{}",
            tier,
            decision,
            triggered.join(",")
        );
        let assessment = RiskAssessment {
            id: assessment_id.to_string(),
            subject_id: subject_id.to_string(),
            score,
            tier,
            decision,
            triggered_rules: triggered,
            assessment_hash: sha256_hex(canonical.as_bytes()),
            resolved: decision == RiskDecision::Allow,
            resolution_note: None,
            evaluated_at: now,
        };
        self.assessments.insert(assessment.id.clone(), assessment.clone());
        self.record_event(
            assessment_id,
            subject_id,
            "evaluated",
            &format!("score={score},decision={:?}", decision),
            now,
        );
        Ok(assessment)
    }

    pub fn resolve_alert(
        &mut self,
        assessment_id: &str,
        reviewer_id: &str,
        note: &str,
        now: u64,
    ) -> Result<RiskAssessment, ModuleError> {
        if reviewer_id.trim().is_empty() {
            return Err(ModuleError::InvalidInput("Reviewer id is required.".into()));
        }
        let item = self
            .assessments
            .get_mut(assessment_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Assessment '{assessment_id}' not found.")))?;
        if item.resolved {
            return Err(ModuleError::InvalidInput("Alert is already resolved.".into()));
        }
        item.resolved = true;
        item.resolution_note = Some(note.trim().to_string());
        let snapshot = item.clone();
        self.record_event(assessment_id, reviewer_id, "alert_resolved", note.trim(), now);
        Ok(snapshot)
    }

    pub fn get_assessment(&self, assessment_id: &str) -> Option<&RiskAssessment> {
        self.assessments.get(assessment_id)
    }

    pub fn list_open_alerts(&self) -> Vec<&RiskAssessment> {
        self.assessments.values().filter(|a| !a.resolved).collect()
    }

    pub fn events_for(&self, record_id: &str) -> Vec<&RiskEvent> {
        self.events.iter().filter(|e| e.record_id == record_id).collect()
    }

    fn record_event(&mut self, record_id: &str, actor_id: &str, action: &str, details: &str, now: u64) {
        self.next_event_id += 1;
        self.events.push(RiskEvent {
            id: self.next_event_id,
            record_id: record_id.to_string(),
            actor_id: actor_id.to_string(),
            action: action.to_string(),
            details: details.to_string(),
            recorded_at: now,
        });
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
        assert!(!frag.action_names.is_empty());
    }

    #[test]
    fn scores_and_classifies_risk_tiers() {
        assert_eq!(score_risk(false, 0, false, false), (0, RiskTier::Low));
        assert_eq!(score_risk(true, 2, false, false), (40, RiskTier::Medium));
        assert_eq!(score_risk(true, 3, true, true).1, RiskTier::High);
    }

    #[test]
    fn engine_evaluates_rules_creates_and_resolves_alerts() {
        let mut engine = FraudRiskEngine::new();
        engine
            .register_rule(
                RiskRule {
                    id: "rule-high-value".into(),
                    name: "High Value".into(),
                    max_amount: Some(10_000),
                    block_proxy_ip: true,
                    weight: 45,
                    enabled: true,
                },
                "admin-1",
                10,
            )
            .unwrap();
        let low = engine
            .evaluate_action(
                "asmt-1",
                "user-1",
                &RiskSignals {
                    new_account: false,
                    failed_attempts: 0,
                    amount_over_limit: false,
                    proxy_ip: false,
                    amount: 500,
                },
                11,
            )
            .unwrap();
        assert_eq!(low.decision, RiskDecision::Allow);
        assert!(low.resolved);

        let blocked = engine
            .evaluate_action(
                "asmt-2",
                "user-2",
                &RiskSignals {
                    new_account: true,
                    failed_attempts: 1,
                    amount_over_limit: false,
                    proxy_ip: true,
                    amount: 25_000,
                },
                12,
            )
            .unwrap();
        assert_eq!(blocked.decision, RiskDecision::Block);
        assert_eq!(blocked.triggered_rules, vec!["rule-high-value".to_string()]);
        assert_eq!(engine.list_open_alerts().len(), 1);
        engine.resolve_alert("asmt-2", "analyst-1", "Verified with user", 15).unwrap();
        assert!(engine.list_open_alerts().is_empty());
        assert!(engine.resolve_alert("asmt-2", "analyst-1", "Duplicate", 16).is_err());
    }
}
