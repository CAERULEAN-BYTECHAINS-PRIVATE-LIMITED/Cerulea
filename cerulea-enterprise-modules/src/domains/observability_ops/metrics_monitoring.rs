use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "metrics-monitoring",
    title: "Metrics & Monitoring",
    raw_category: "Observability & Ops",
    domain: "observability_ops",
    division: None,
    blurb: "Collect and visualize node and chain health metrics.",
    depends_on: &["rpc"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Metrics Monitoring"];
pub const ACTIONS: &[&str] = &["set_threshold", "evaluate", "acknowledge_all", "open_alerts"];

pub const ALERT_EVENT_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "rule_id", field_type: "string", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "observed", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "acknowledged", field_type: "boolean", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AlertEvent {
    pub rule_id: String,
    pub observed: i128,
    pub acknowledged: bool,
}

/// Threshold alert engine tracking breaches and operator acknowledgements.
pub struct MetricsMonitoringEngine {
    thresholds: BTreeMap<String, i128>,
    alerts: Vec<AlertEvent>,
}

impl MetricsMonitoringEngine {
    pub fn new() -> Self {
        Self { thresholds: BTreeMap::new(), alerts: Vec::new() }
    }

    pub fn set_threshold(&mut self, rule_id: &str, max_value: i128) -> Result<(), EnterpriseError> {
        if rule_id.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("rule_id is required".into()));
        }
        self.thresholds.insert(rule_id.to_string(), max_value);
        Ok(())
    }

    pub fn evaluate(&mut self, rule_id: &str, observed: i128) -> Result<bool, EnterpriseError> {
        let &limit = self.thresholds.get(rule_id).ok_or_else(|| EnterpriseError::NotFound(rule_id.into()))?;
        if observed > limit {
            self.alerts.push(AlertEvent { rule_id: rule_id.to_string(), observed, acknowledged: false });
            return Ok(true);
        }
        Ok(false)
    }

    pub fn acknowledge_all(&mut self, rule_id: &str) -> usize {
        let mut count = 0;
        for a in &mut self.alerts {
            if a.rule_id == rule_id && !a.acknowledged {
                a.acknowledged = true;
                count += 1;
            }
        }
        count
    }

    pub fn open_alerts(&self) -> usize {
        self.alerts.iter().filter(|a| !a.acknowledged).count()
    }
}

impl Default for MetricsMonitoringEngine {
    fn default() -> Self { Self::new() }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn triggers_and_acknowledges_threshold_alerts() {
        let mut eng = MetricsMonitoringEngine::new();
        eng.set_threshold("cpu_pct", 80).unwrap();
        assert!(!eng.evaluate("cpu_pct", 70).unwrap());
        assert!(eng.evaluate("cpu_pct", 92).unwrap());
        assert_eq!(eng.open_alerts(), 1);
        assert_eq!(eng.acknowledge_all("cpu_pct"), 1);
        assert_eq!(eng.open_alerts(), 0);
    }
}
