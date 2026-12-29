use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "cold-chain-monitoring",
    title: "Cold-Chain Monitoring",
    raw_category: "Supply Chain",
    domain: "supply_chain",
    division: None,
    blurb: "Condition telemetry with threshold alerts and audits.",
    depends_on: &["traceability-ledger"],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];
pub const ACTIONS: &[&str] = &["authorize_reporter", "submit_reading", "dispute_latest", "read_fresh"];

pub const ORACLE_READING_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "feed_id", field_type: "string", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "value", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "observed_at", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "reporter", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "disputed", field_type: "boolean", storage: FieldStorage::Database, required: true, unique: false, private: false },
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
pub struct OracleReading {
    pub feed_id: String,
    pub value: i128,
    pub observed_at: u64,
    pub reporter: String,
    pub disputed: bool,
}

/// Authorized oracle feed store enforcing monotonic timestamps, reporter permissions,
/// staleness checks, and reading disputes.
pub struct ColdChainMonitoringEngine {
    admin: String,
    max_staleness_secs: u64,
    reporters: BTreeSet<String>,
    latest: BTreeMap<String, OracleReading>,
}

impl ColdChainMonitoringEngine {
    pub fn new(admin: &str, max_staleness_secs: u64) -> Result<Self, EnterpriseError> {
        if admin.trim().is_empty() || max_staleness_secs == 0 {
            return Err(EnterpriseError::InvalidInput("admin and positive staleness window required".into()));
        }
        let mut reporters = BTreeSet::new();
        reporters.insert(admin.to_string());
        Ok(Self {
            admin: admin.to_string(),
            max_staleness_secs,
            reporters,
            latest: BTreeMap::new(),
        })
    }

    pub fn authorize_reporter(&mut self, caller: &str, reporter: &str) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can authorize reporters".into()));
        }
        self.reporters.insert(reporter.to_string());
        Ok(())
    }

    pub fn submit_reading(&mut self, reporter: &str, feed_id: &str, value: i128, observed_at: u64) -> Result<(), EnterpriseError> {
        if !self.reporters.contains(reporter) {
            return Err(EnterpriseError::Unauthorized("caller is not an authorized reporter".into()));
        }
        if feed_id.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("feed_id is required".into()));
        }
        if let Some(prev) = self.latest.get(feed_id) {
            if observed_at <= prev.observed_at {
                return Err(EnterpriseError::Restricted("timestamp must advance monotonically".into()));
            }
        }
        self.latest.insert(feed_id.to_string(), OracleReading {
            feed_id: feed_id.to_string(),
            value,
            observed_at,
            reporter: reporter.to_string(),
            disputed: false,
        });
        Ok(())
    }

    pub fn dispute_latest(&mut self, caller: &str, feed_id: &str) -> Result<(), EnterpriseError> {
        if caller.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("caller is required".into()));
        }
        let r = self.latest.get_mut(feed_id).ok_or_else(|| EnterpriseError::NotFound(feed_id.into()))?;
        r.disputed = true;
        Ok(())
    }

    pub fn read_fresh(&self, feed_id: &str, now: u64) -> Result<&OracleReading, EnterpriseError> {
        let r = self.latest.get(feed_id).ok_or_else(|| EnterpriseError::NotFound(feed_id.into()))?;
        if r.disputed {
            return Err(EnterpriseError::Restricted("reading is under dispute".into()));
        }
        if now.saturating_sub(r.observed_at) > self.max_staleness_secs {
            return Err(EnterpriseError::Expired("oracle reading is stale".into()));
        }
        Ok(r)
    }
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
    fn enforces_monotonic_timestamp_staleness_and_dispute() {
        let mut oracle = ColdChainMonitoringEngine::new("admin", 60).unwrap();
        oracle.authorize_reporter("admin", "sensor_1").unwrap();
        oracle.submit_reading("sensor_1", "f1", 420, 100).unwrap();
        assert_eq!(oracle.read_fresh("f1", 150).unwrap().value, 420);
        assert!(matches!(oracle.read_fresh("f1", 200), Err(EnterpriseError::Expired(_))));
        assert!(matches!(oracle.submit_reading("sensor_1", "f1", 430, 99), Err(EnterpriseError::Restricted(_))));
        oracle.dispute_latest("auditor", "f1").unwrap();
        assert!(matches!(oracle.read_fresh("f1", 150), Err(EnterpriseError::Restricted(_))));
    }
}
