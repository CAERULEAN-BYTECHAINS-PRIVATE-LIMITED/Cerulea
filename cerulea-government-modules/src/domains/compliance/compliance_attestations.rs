use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "compliance-attestations",
    title: "Compliance Attestations",
    raw_category: "Compliance",
    domain: "compliance",
    division: Some("govt"),
    blurb: "Policy attestations with reviews and expiries.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Compliance Attestations"];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

use crate::types::GovError;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ComplianceAttestation { pub id: String, pub framework: String, pub subject: String, pub valid_until: u64, pub revoked: bool }

/// Regulatory compliance attestation ledger with framework tagging and expiry checks.
#[derive(Debug, Default)]
pub struct ComplianceAttestationLedger {
    items: BTreeMap<String, ComplianceAttestation>,
}

impl ComplianceAttestationLedger {
    pub fn attest(&mut self, id: &str, framework: &str, subject: &str, valid_until: u64) -> Result<(), GovError> {
        if id.trim().is_empty() || framework.trim().is_empty() || subject.trim().is_empty() {
            return Err(GovError::InvalidInput("id, framework, and subject required.".into()));
        }
        self.items.insert(id.to_string(), ComplianceAttestation { id: id.to_string(), framework: framework.to_string(), subject: subject.to_string(), valid_until, revoked: false });
        Ok(())
    }

    pub fn is_valid(&self, id: &str, now: u64) -> bool {
        self.items.get(id).map(|a| !a.revoked && now <= a.valid_until).unwrap_or(false)
    }

    pub fn revoke(&mut self, id: &str) -> Result<(), GovError> {
        let a = self.items.get_mut(id).ok_or_else(|| GovError::NotFound("Attestation not found.".into()))?;
        a.revoked = true;
        Ok(())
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
    fn attests_checks_expiry_and_revokes() {
        let mut l = ComplianceAttestationLedger::default();
        l.attest("att1", "ISO-27001", "agency_a", 500).unwrap();
        assert!(l.is_valid("att1", 100));
        assert!(!l.is_valid("att1", 501));
        l.revoke("att1").unwrap();
        assert!(!l.is_valid("att1", 100));
    }
}
