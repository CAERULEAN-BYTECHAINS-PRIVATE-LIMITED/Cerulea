use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "test-data-factory",
    title: "Test Data Factory",
    raw_category: "DevEx",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Generate repeatable seed data and fixtures.",
    depends_on: &["job-queue"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by test-data-factory.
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

/// Repeatable seeded fixture generator for automated test suites.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FixtureFactory {
    seed: u64,
    counter: u64,
}

impl FixtureFactory {
    pub fn new(seed: u64) -> Self {
        Self { seed, counter: 0 }
    }

    pub fn next_id(&mut self, prefix: &str) -> Result<String, ModuleError> {
        require_non_empty(prefix, "prefix")?;
        self.counter += 1;
        let mix = self.seed.wrapping_add(self.counter.wrapping_mul(0x9e3779b9));
        Ok(format!("{prefix}_{:08x}", (mix & 0xffff_ffff) as u32))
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
    fn produces_deterministic_fixture_ids_per_seed() {
        let mut f1 = FixtureFactory::new(42);
        let mut f2 = FixtureFactory::new(42);
        assert_eq!(f1.next_id("usr").unwrap(), f2.next_id("usr").unwrap());
        assert_ne!(f1.next_id("usr").unwrap(), f2.next_id("other").unwrap());
    }
}
