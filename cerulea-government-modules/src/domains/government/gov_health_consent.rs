use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "gov-health-consent",
    title: "Health Consent & Purpose Gate",
    raw_category: "Government",
    domain: "government",
    division: None,
    blurb: "Health Consent & Purpose Gate for sovereign Government deployments.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

use crate::types::GovError;

/// Granular revocable citizen health-record consent ledger with expiry.
#[derive(Debug, Default)]
pub struct HealthConsentLedger {
    grants: BTreeMap<(String, String), (String, u64, bool)>,
}

impl HealthConsentLedger {
    pub fn grant(&mut self, patient: &str, provider: &str, purpose: &str, expires_at: u64) -> Result<(), GovError> {
        if patient.trim().is_empty() || provider.trim().is_empty() || purpose.trim().is_empty() {
            return Err(GovError::InvalidInput("patient, provider, and purpose required.".into()));
        }
        self.grants.insert((patient.to_string(), provider.to_string()), (purpose.to_string(), expires_at, false));
        Ok(())
    }

    pub fn revoke(&mut self, patient: &str, provider: &str) -> Result<(), GovError> {
        let g = self.grants.get_mut(&(patient.to_string(), provider.to_string())).ok_or_else(|| GovError::NotFound("Consent not found.".into()))?;
        g.2 = true;
        Ok(())
    }

    pub fn has_consent(&self, patient: &str, provider: &str, purpose: &str, now: u64) -> bool {
        self.grants.get(&(patient.to_string(), provider.to_string()))
            .map(|(p, exp, rev)| !*rev && p == purpose && now <= *exp)
            .unwrap_or(false)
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
    fn enforces_purpose_expiry_and_revocation() {
        let mut h = HealthConsentLedger::default();
        h.grant("p1", "clinic", "treatment", 200).unwrap();
        assert!(h.has_consent("p1", "clinic", "treatment", 100));
        assert!(!h.has_consent("p1", "clinic", "marketing", 100));
        assert!(!h.has_consent("p1", "clinic", "treatment", 201));
        h.revoke("p1", "clinic").unwrap();
        assert!(!h.has_consent("p1", "clinic", "treatment", 100));
    }
}
