use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "ent-kyc-aml",
    title: "KYC/AML Compliance",
    raw_category: "Enterprise",
    domain: "enterprise",
    division: Some("enterprise"),
    blurb: "Regulated onboarding with identity checks and sanctions screening.",
    depends_on: &["kyc-utility-registry"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Kyc Aml Compliance"];
pub const ACTIONS: &[&str] = &["add_sanctioned", "screen", "is_cleared"];

pub const SCREENING_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "subject_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "sanctioned", field_type: "boolean", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "identity_documents", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: true },
    FieldSchema { name: "reviewer_notes", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: true },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OnboardingStatus {
    Cleared,
    ReviewRequired,
    BlockedSanctions,
}

/// Regulated onboarding compliance engine checking sanctions lists and risk scores.
pub struct KycAmlComplianceEngine {
    compliance_officer: String,
    sanctioned_ids: BTreeSet<String>,
    decisions: BTreeMap<String, OnboardingStatus>,
}

impl KycAmlComplianceEngine {
    pub fn new(compliance_officer: &str) -> Result<Self, EnterpriseError> {
        if compliance_officer.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("compliance_officer is required".into()));
        }
        Ok(Self {
            compliance_officer: compliance_officer.to_string(),
            sanctioned_ids: BTreeSet::new(),
            decisions: BTreeMap::new(),
        })
    }

    pub fn add_sanctioned(&mut self, caller: &str, subject_id: &str) -> Result<(), EnterpriseError> {
        if caller != self.compliance_officer {
            return Err(EnterpriseError::Unauthorized("only compliance officer can update sanctions".into()));
        }
        self.sanctioned_ids.insert(subject_id.to_ascii_lowercase());
        Ok(())
    }

    pub fn screen(&mut self, subject_id: &str, risk_score: u8) -> Result<OnboardingStatus, EnterpriseError> {
        let key = subject_id.to_ascii_lowercase();
        if key.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("subject_id is required".into()));
        }
        let status = if self.sanctioned_ids.contains(&key) {
            OnboardingStatus::BlockedSanctions
        } else if risk_score >= 70 {
            OnboardingStatus::ReviewRequired
        } else {
            OnboardingStatus::Cleared
        };
        self.decisions.insert(key, status);
        Ok(status)
    }

    pub fn is_cleared(&self, subject_id: &str) -> bool {
        self.decisions.get(&subject_id.to_ascii_lowercase()) == Some(&OnboardingStatus::Cleared)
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
    fn blocks_sanctions_and_flags_high_risk_subjects() {
        let mut eng = KycAmlComplianceEngine::new("aml_admin").unwrap();
        eng.add_sanctioned("aml_admin", "bad_actor").unwrap();
        assert_eq!(eng.screen("bad_actor", 10).unwrap(), OnboardingStatus::BlockedSanctions);
        assert_eq!(eng.screen("high_risk", 85).unwrap(), OnboardingStatus::ReviewRequired);
        assert_eq!(eng.screen("good_user", 20).unwrap(), OnboardingStatus::Cleared);
        assert!(eng.is_cleared("good_user"));
        assert!(!eng.is_cleared("bad_actor"));
    }
}
