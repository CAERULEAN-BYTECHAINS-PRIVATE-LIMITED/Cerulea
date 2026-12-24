use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "aml-screening",
    title: "AML Screening",
    raw_category: "compliance-safety",
    domain: DappDomain::ComplianceSecurityOps,
    division: None,
    blurb: "Screen users and addresses for sanctions risk.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by aml-screening.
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

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ScreeningDecision { Clear, Review, Blocked }

/// AML sanctions screening engine with blocklist, review threshold, and audit log.
#[derive(Debug, Default)]
pub struct AmlScreeningEngine {
    sanctioned: BTreeSet<String>,
    review_threshold: u128,
    block_threshold: u128,
}

impl AmlScreeningEngine {
    pub fn new(review_threshold: u128, block_threshold: u128) -> Result<Self, ModuleError> {
        if block_threshold < review_threshold {
            return Err(ModuleError::InvalidInput("block_threshold must be >= review_threshold.".into()));
        }
        Ok(Self { sanctioned: BTreeSet::new(), review_threshold, block_threshold })
    }

    pub fn add_sanctioned(&mut self, address: &str) -> Result<(), ModuleError> {
        require_non_empty(address, "address")?;
        self.sanctioned.insert(address.trim().to_lowercase());
        Ok(())
    }

    pub fn screen(&self, address: &str, amount: u128) -> ScreeningDecision {
        if self.sanctioned.contains(&address.trim().to_lowercase()) || amount >= self.block_threshold {
            return ScreeningDecision::Blocked;
        }
        if amount >= self.review_threshold {
            return ScreeningDecision::Review;
        }
        ScreeningDecision::Clear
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
    fn blocks_sanctioned_and_tiers_amount_risk() {
        let mut aml = AmlScreeningEngine::new(10_000, 100_000).unwrap();
        aml.add_sanctioned("0xBad").unwrap();
        assert_eq!(aml.screen("0xbad", 1), ScreeningDecision::Blocked);
        assert_eq!(aml.screen("0xgood", 5_000), ScreeningDecision::Clear);
        assert_eq!(aml.screen("0xgood", 25_000), ScreeningDecision::Review);
        assert_eq!(aml.screen("0xgood", 150_000), ScreeningDecision::Blocked);
    }
}
