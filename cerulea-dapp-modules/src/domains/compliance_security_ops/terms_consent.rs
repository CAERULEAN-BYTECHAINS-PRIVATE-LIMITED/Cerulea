use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "terms-consent",
    title: "Terms and Consent",
    raw_category: "compliance-safety",
    domain: DappDomain::ComplianceSecurityOps,
    division: None,
    blurb: "Collect and track user consent versions.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by terms-consent.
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

/// Tracks versioned user consent acceptance and withdrawal per policy document.
#[derive(Debug, Default)]
pub struct TermsConsentEngine {
    active_version: BTreeMap<String, u32>,
    accepted: BTreeMap<(String, String), (u32, u64)>,
}

impl TermsConsentEngine {
    pub fn publish_version(&mut self, policy: &str, version: u32) -> Result<(), ModuleError> {
        require_non_empty(policy, "policy")?;
        if version == 0 { return Err(ModuleError::InvalidInput("Version must be >= 1.".into())); }
        let current = self.active_version.get(policy).copied().unwrap_or(0);
        if version <= current { return Err(ModuleError::InvalidInput("Version must strictly increase.".into())); }
        self.active_version.insert(policy.to_string(), version);
        Ok(())
    }

    pub fn accept(&mut self, account: &str, policy: &str, version: u32, now: u64) -> Result<(), ModuleError> {
        require_non_empty(account, "account")?;
        let active = self.active_version.get(policy).copied().ok_or_else(|| ModuleError::NotFound("Policy not found.".into()))?;
        if version != active { return Err(ModuleError::InvalidInput("Must accept latest active version.".into())); }
        self.accepted.insert((account.to_string(), policy.to_string()), (version, now));
        Ok(())
    }

    pub fn has_current_consent(&self, account: &str, policy: &str) -> bool {
        let Some(&active) = self.active_version.get(policy) else { return false };
        self.accepted.get(&(account.to_string(), policy.to_string())).map(|(v, _)| *v == active).unwrap_or(false)
    }

    pub fn withdraw(&mut self, account: &str, policy: &str) {
        self.accepted.remove(&(account.to_string(), policy.to_string()));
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
    fn enforces_versioned_consent_and_withdrawal() {
        let mut tc = TermsConsentEngine::default();
        tc.publish_version("privacy", 1).unwrap();
        assert!(!tc.has_current_consent("alice", "privacy"));
        tc.accept("alice", "privacy", 1, 100).unwrap();
        assert!(tc.has_current_consent("alice", "privacy"));
        tc.publish_version("privacy", 2).unwrap();
        assert!(!tc.has_current_consent("alice", "privacy"));
        tc.accept("alice", "privacy", 2, 200).unwrap();
        assert!(tc.has_current_consent("alice", "privacy"));
        tc.withdraw("alice", "privacy");
        assert!(!tc.has_current_consent("alice", "privacy"));
    }
}
