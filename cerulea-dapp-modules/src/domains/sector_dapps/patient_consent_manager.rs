use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "patient-consent",
    title: "Patient Consent Manager",
    raw_category: "Healthcare",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Granular, revocable patient consent for health record access by provider type and purpose.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["PatientConsent", "ConsentAudit"];

pub const ACTIONS: &[&str] = &[
    "grant_consent",
    "revoke_consent",
    "check_access",
    "audit_trail",
    "anchor_record",
];

/// Represents one verifiable record anchored by patient-consent-manager.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for patient-consent-manager.
pub fn anchor_record(
    record_id: &str,
    actor: &str,
    status: &str,
    content_hash: &str,
) -> Result<ModuleRecord, ModuleError> {
    require_non_empty(record_id, "record_id")?;
    require_non_empty(actor, "actor")?;
    require_non_empty(status, "status")?;
    require_non_empty(content_hash, "content_hash")?;
    Ok(ModuleRecord {
        record_id: record_id.to_string(),
        actor: actor.to_string(),
        status: status.to_string(),
        content_hash: content_hash.to_string(),
    })
}

/// Builds the Blueprint fragment contributed by patient-consent-manager.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConsentGrant {
    pub id: String,
    pub patient_id: String,
    pub provider_id: String,
    pub category: String,
    pub purpose: String,
    pub expires_at: u64,
    pub revoked: bool,
}

/// Stateful granular patient consent engine with purpose/category gating and audit logs.
#[derive(Debug, Default)]
pub struct PatientConsentEngine {
    grants: BTreeMap<String, ConsentGrant>,
    audits: Vec<(String, String, u64)>,
}

impl PatientConsentEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn grant_consent(
        &mut self,
        id: &str,
        patient_id: &str,
        provider_id: &str,
        category: &str,
        purpose: &str,
        expires_at: u64,
        now: u64,
    ) -> Result<ConsentGrant, ModuleError> {
        require_non_empty(id, "id")?;
        require_non_empty(patient_id, "patient_id")?;
        require_non_empty(provider_id, "provider_id")?;
        require_non_empty(category, "category")?;
        require_non_empty(purpose, "purpose")?;
        if expires_at <= now {
            return Err(ModuleError::InvalidInput("Consent expiry must be in the future.".into()));
        }
        if self.grants.contains_key(id) {
            return Err(ModuleError::AlreadyExists(format!("Consent '{id}' already exists.")));
        }
        let grant = ConsentGrant {
            id: id.to_string(),
            patient_id: patient_id.to_string(),
            provider_id: provider_id.to_string(),
            category: category.to_string(),
            purpose: purpose.to_string(),
            expires_at,
            revoked: false,
        };
        self.grants.insert(id.to_string(), grant.clone());
        self.audits.push((id.to_string(), "granted".into(), now));
        Ok(grant)
    }

    pub fn revoke_consent(&mut self, id: &str, patient_id: &str, now: u64) -> Result<(), ModuleError> {
        let g = self
            .grants
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Consent '{id}' not found.")))?;
        if g.patient_id != patient_id {
            return Err(ModuleError::Unauthorized("Only the patient can revoke consent.".into()));
        }
        g.revoked = true;
        self.audits.push((id.to_string(), "revoked".into(), now));
        Ok(())
    }

    pub fn check_access(
        &self,
        patient_id: &str,
        provider_id: &str,
        category: &str,
        purpose: &str,
        now: u64,
    ) -> bool {
        self.grants.values().any(|g| {
            !g.revoked
                && g.patient_id == patient_id
                && g.provider_id == provider_id
                && g.category == category
                && g.purpose == purpose
                && now <= g.expires_at
        })
    }

    pub fn audit_trail(&self, consent_id: &str) -> Vec<&(String, String, u64)> {
        self.audits.iter().filter(|(id, _, _)| id == consent_id).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment_and_anchors_record() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::SectorDapps);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
        assert!(frag.action_names.len() >= 2);

        let rec = anchor_record("rec_1", "actor_1", "active", "0xabc123").unwrap();
        assert_eq!(rec.record_id, "rec_1");
        assert!(anchor_record("", "actor_1", "active", "0xabc123").is_err());
    }

    #[test]
    fn engine_gates_access_by_purpose_and_revocation() {
        let mut engine = PatientConsentEngine::new();
        engine.grant_consent("c1", "pat-1", "hosp-1", "labs", "treatment", 500, 10).unwrap();
        assert!(engine.check_access("pat-1", "hosp-1", "labs", "treatment", 100));
        assert!(!engine.check_access("pat-1", "hosp-1", "labs", "marketing", 100));
        assert!(!engine.check_access("pat-1", "hosp-1", "labs", "treatment", 501));
        engine.revoke_consent("c1", "pat-1", 120).unwrap();
        assert!(!engine.check_access("pat-1", "hosp-1", "labs", "treatment", 130));
        assert_eq!(engine.audit_trail("c1").len(), 2);
    }
}
