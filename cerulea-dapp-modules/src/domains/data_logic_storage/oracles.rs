use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "oracles",
    title: "External Data Oracles",
    raw_category: "data-logic",
    domain: DappDomain::DataLogicStorage,
    division: None,
    blurb: "Bring off-chain data into deterministic logic.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Price"];

/// Builds the Blueprint fragment contributed by oracles.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use std::collections::BTreeSet;
use crate::types::ModuleError;
use crate::validator::require_non_empty;

/// Multi-reporter oracle feed aggregator computing median values with staleness checks.
#[derive(Debug, Default)]
pub struct OracleFeedEngine {
    reporters: BTreeSet<String>,
    submissions: BTreeMap<String, Vec<(String, i128, u64)>>,
}

impl OracleFeedEngine {
    pub fn authorize_reporter(&mut self, reporter: &str) -> Result<(), ModuleError> {
        require_non_empty(reporter, "reporter")?;
        self.reporters.insert(reporter.to_string());
        Ok(())
    }

    pub fn submit(&mut self, reporter: &str, feed: &str, value: i128, ts: u64) -> Result<(), ModuleError> {
        if !self.reporters.contains(reporter) { return Err(ModuleError::Unauthorized("Reporter not authorized.".into())); }
        require_non_empty(feed, "feed")?;
        self.submissions.entry(feed.to_string()).or_default().push((reporter.to_string(), value, ts));
        Ok(())
    }

    pub fn median_fresh(&self, feed: &str, max_age_secs: u64, now: u64) -> Result<i128, ModuleError> {
        let mut vals: Vec<i128> = self.submissions
            .get(feed)
            .map(|list| list.iter().filter(|(_, _, ts)| now.saturating_sub(*ts) <= max_age_secs).map(|(_, v, _)| *v).collect())
            .unwrap_or_default();
        if vals.is_empty() { return Err(ModuleError::Expired("No fresh oracle submissions.".into())); }
        vals.sort();
        Ok(vals[vals.len() / 2])
    }
}

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const ORACLES_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "pair", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "value", field_type: "decimal", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "source", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "ts", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::DataLogicStorage);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn computes_fresh_median_from_authorized_reporters() {
        let mut eng = OracleFeedEngine::default();
        assert!(eng.submit("r1", "ETH", 100, 10).is_err());
        eng.authorize_reporter("r1").unwrap();
        eng.authorize_reporter("r2").unwrap();
        eng.authorize_reporter("r3").unwrap();
        eng.submit("r1", "ETH", 100, 50).unwrap();
        eng.submit("r2", "ETH", 150, 50).unwrap();
        eng.submit("r3", "ETH", 120, 50).unwrap();
        assert_eq!(eng.median_fresh("ETH", 60, 80).unwrap(), 120);
        assert!(eng.median_fresh("ETH", 10, 80).is_err());
    }

    #[test]
    fn routes_storage_and_generates_sql_ddl() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "rec-1".into());
        row.insert("pair".into(), "db-val".into());
        let (on_chain, local_db) = route_storage(ORACLES_SCHEMA, &row);
        assert!(on_chain.is_empty());
        assert!(sql_ddl("oracles", ORACLES_SCHEMA).contains("oracles"));
        assert!(!on_chain.contains_key("pair"));
        assert_eq!(local_db.get("pair").map(String::as_str), Some("db-val"));
    }
}
