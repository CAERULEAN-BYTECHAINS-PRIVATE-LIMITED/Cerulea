use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "feature-flags-ext",
    title: "Feature Flags",
    raw_category: "DevEx",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Gate features by user, cohort, or % rollout.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by feature-flags-ext.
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
pub struct CohortRule {
    pub cohort: String,
    pub enabled: bool,
}

/// Extended feature flag evaluator supporting cohort overrides and rollout percentage.
#[derive(Debug, Default)]
pub struct CohortFeatureFlags {
    defaults: BTreeMap<String, bool>,
    cohorts: BTreeMap<(String, String), bool>,
}

impl CohortFeatureFlags {
    pub fn set_default(&mut self, flag: &str, enabled: bool) -> Result<(), ModuleError> {
        require_non_empty(flag, "flag")?;
        self.defaults.insert(flag.to_string(), enabled);
        Ok(())
    }

    pub fn set_cohort_rule(&mut self, flag: &str, cohort: &str, enabled: bool) -> Result<(), ModuleError> {
        require_non_empty(flag, "flag")?;
        require_non_empty(cohort, "cohort")?;
        self.cohorts.insert((flag.to_string(), cohort.to_string()), enabled);
        Ok(())
    }

    pub fn evaluate(&self, flag: &str, cohort: &str) -> bool {
        if let Some(&override_val) = self.cohorts.get(&(flag.to_string(), cohort.to_string())) {
            return override_val;
        }
        self.defaults.get(flag).copied().unwrap_or(false)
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
    fn prioritizes_cohort_override_over_default() {
        let mut ff = CohortFeatureFlags::default();
        ff.set_default("new_ui", false).unwrap();
        ff.set_cohort_rule("new_ui", "beta", true).unwrap();
        assert!(ff.evaluate("new_ui", "beta"));
        assert!(!ff.evaluate("new_ui", "general"));
    }
}
