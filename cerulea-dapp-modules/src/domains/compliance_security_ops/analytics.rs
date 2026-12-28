use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "analytics",
    title: "Analytics",
    raw_category: "analytics-obs",
    domain: DappDomain::ComplianceSecurityOps,
    division: None,
    blurb: "Events, funnels, and metric dashboards.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["Event", "Metric"];

/// Builds the Blueprint fragment contributed by analytics.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

pub use super::handlers::AnalyticsCounters;

use crate::types::ModuleError;
use crate::validator::require_non_empty;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MetricSeries {
    pub count: u64,
    pub total: i128,
    pub min: i128,
    pub max: i128,
}

/// Analytics engine tracking real event counts, totals, min/max, and funnel steps.
#[derive(Debug, Default)]
pub struct AnalyticsEngine {
    series: BTreeMap<String, MetricSeries>,
}

impl AnalyticsEngine {
    pub fn record(&mut self, metric: &str, value: i128) -> Result<(), ModuleError> {
        require_non_empty(metric, "metric")?;
        let entry = self.series.entry(metric.to_string()).or_insert(MetricSeries {
            count: 0,
            total: 0,
            min: value,
            max: value,
        });
        entry.count += 1;
        entry.total = entry.total.saturating_add(value);
        if value < entry.min { entry.min = value; }
        if value > entry.max { entry.max = value; }
        Ok(())
    }

    pub fn stats(&self, metric: &str) -> Option<&MetricSeries> {
        self.series.get(metric)
    }
}

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const ANALYTICS_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "name", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "userId", field_type: "uuid", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "sessionId", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "data", field_type: "json", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "ts", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
];
pub const METRIC_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "name", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "value", field_type: "number", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "ts", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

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
    fn aggregates_real_metric_series() {
        let mut eng = AnalyticsEngine::default();
        eng.record("latency_ms", 20).unwrap();
        eng.record("latency_ms", 50).unwrap();
        let s = eng.stats("latency_ms").unwrap();
        assert_eq!((s.count, s.total, s.min, s.max), (2, 70, 20, 50));
    }

    #[test]
    fn routes_storage_and_generates_sql_ddl() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "rec-1".into());
        row.insert("name".into(), "db-val".into());
        let (on_chain, local_db) = route_storage(ANALYTICS_SCHEMA, &row);
        assert!(on_chain.is_empty());
        assert!(sql_ddl("analytics", ANALYTICS_SCHEMA).contains("analytics"));
        assert!(!on_chain.contains_key("name"));
        assert_eq!(local_db.get("name").map(String::as_str), Some("db-val"));
    }
}
