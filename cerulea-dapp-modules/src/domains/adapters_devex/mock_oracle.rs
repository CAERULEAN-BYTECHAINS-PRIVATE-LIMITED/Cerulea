use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "mock-oracle",
    title: "Mock Oracle Feeds (Dev)",
    raw_category: "DevEx",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Deterministic or randomizable feeds for tests.",
    depends_on: &["local-chain-devnet"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by mock-oracle.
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

/// Deterministic oracle feed harness for automated tests.
#[derive(Debug, Default)]
pub struct DeterministicOracle {
    values: BTreeMap<String, (i128, u64)>,
}

impl DeterministicOracle {
    pub fn set_value(&mut self, feed_id: &str, value: i128, timestamp: u64) -> Result<(), ModuleError> {
        require_non_empty(feed_id, "feed_id")?;
        self.values.insert(feed_id.to_string(), (value, timestamp));
        Ok(())
    }

    pub fn read(&self, feed_id: &str) -> Result<(i128, u64), ModuleError> {
        self.values.get(feed_id).copied().ok_or_else(|| ModuleError::NotFound("Feed value not set.".into()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::AdaptersDevex);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn stores_and_reads_deterministic_values() {
        let mut o = DeterministicOracle::default();
        o.set_value("BTC/USD", 65_000, 100).unwrap();
        assert_eq!(o.read("BTC/USD").unwrap(), (65_000, 100));
        assert!(o.read("MISSING").is_err());
    }
}
