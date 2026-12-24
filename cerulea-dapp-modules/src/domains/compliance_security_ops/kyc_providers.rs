use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "kyc-providers",
    title: "KYC Provider Adapters",
    raw_category: "Compliance & Safety",
    domain: DappDomain::ComplianceSecurityOps,
    division: None,
    blurb: "Pluggable KYC workflows with multiple providers.",
    depends_on: &["kyc"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by kyc-providers.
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
pub struct KycCheckRecord {
    pub check_id: String,
    pub provider: String,
    pub applicant: String,
    pub passed: bool,
}

/// Pluggable KYC provider registry recording verification results per applicant.
#[derive(Debug, Default)]
pub struct KycProvidersEngine {
    checks: BTreeMap<String, KycCheckRecord>,
}

impl KycProvidersEngine {
    pub fn record_check(&mut self, check_id: &str, provider: &str, applicant: &str, passed: bool) -> Result<(), ModuleError> {
        require_non_empty(check_id, "check_id")?;
        require_non_empty(provider, "provider")?;
        require_non_empty(applicant, "applicant")?;
        self.checks.insert(check_id.to_string(), KycCheckRecord {
            check_id: check_id.to_string(),
            provider: provider.to_string(),
            applicant: applicant.to_string(),
            passed,
        });
        Ok(())
    }

    pub fn has_passed(&self, applicant: &str) -> bool {
        self.checks.values().any(|c| c.applicant == applicant && c.passed)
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
    fn tracks_kyc_provider_outcomes() {
        let mut eng = KycProvidersEngine::default();
        eng.record_check("chk_1", "sumsub", "alice", false).unwrap();
        assert!(!eng.has_passed("alice"));
        eng.record_check("chk_2", "onfido", "alice", true).unwrap();
        assert!(eng.has_passed("alice"));
    }
}
