use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "kyc-utility-registry",
    title: "KYC/AML Utility Registry",
    raw_category: "Identity & Registry",
    domain: "identity_registry",
    division: Some("enterprise"),
    blurb: "Shared identity attestations with expiry and revocation.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Kyc Utility Registry"];
pub const ACTIONS: &[&str] = &["authorize_issuer", "remove_issuer", "issue_attestation", "revoke_attestation", "verify_subject"];

pub const KYC_ATTESTATION_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "attestation_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "subject_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "issuer_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "jurisdiction", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "tier", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "aml_clear", field_type: "boolean", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "issued_at", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "expires_at", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "revoked", field_type: "boolean", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "revoke_reason", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum KycTier {
    Basic = 1,
    Enhanced = 2,
    Institutional = 3,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KycAttestation {
    pub attestation_id: String,
    pub subject_id: String,
    pub issuer_id: String,
    pub jurisdiction: String,
    pub tier: KycTier,
    pub aml_clear: bool,
    pub issued_at: u64,
    pub expires_at: u64,
    pub revoked: bool,
    pub revoke_reason: Option<String>,
}

/// Shared KYC/AML utility registry allowing accredited issuers to record,
/// query, and revoke expiring identity attestations across consortium members.
pub struct KycUtilityRegistry {
    admin: String,
    issuers: BTreeSet<String>,
    attestations: BTreeMap<String, KycAttestation>,
    latest_by_subject: BTreeMap<String, String>,
    next_seq: u64,
}

impl KycUtilityRegistry {
    pub fn new(admin: &str) -> Result<Self, EnterpriseError> {
        if admin.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("admin is required".into()));
        }
        let mut issuers = BTreeSet::new();
        issuers.insert(admin.to_string());
        Ok(Self {
            admin: admin.to_string(),
            issuers,
            attestations: BTreeMap::new(),
            latest_by_subject: BTreeMap::new(),
            next_seq: 1,
        })
    }

    pub fn authorize_issuer(&mut self, caller: &str, issuer_id: &str) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can authorize issuers".into()));
        }
        if issuer_id.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("issuer_id is required".into()));
        }
        self.issuers.insert(issuer_id.to_string());
        Ok(())
    }

    pub fn remove_issuer(&mut self, caller: &str, issuer_id: &str) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can remove issuers".into()));
        }
        if issuer_id == self.admin {
            return Err(EnterpriseError::Restricted("cannot remove admin issuer".into()));
        }
        self.issuers.remove(issuer_id);
        Ok(())
    }

    pub fn issue_attestation(
        &mut self,
        issuer: &str,
        subject_id: &str,
        jurisdiction: &str,
        tier: KycTier,
        aml_clear: bool,
        now: u64,
        expires_at: u64,
    ) -> Result<KycAttestation, EnterpriseError> {
        if !self.issuers.contains(issuer) {
            return Err(EnterpriseError::Unauthorized("caller is not an authorized KYC issuer".into()));
        }
        if subject_id.trim().is_empty() || jurisdiction.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("subject_id and jurisdiction required".into()));
        }
        if expires_at <= now {
            return Err(EnterpriseError::InvalidInput("expires_at must be in the future".into()));
        }
        let attestation_id = format!("kyc_{:06}", self.next_seq);
        self.next_seq += 1;
        let att = KycAttestation {
            attestation_id: attestation_id.clone(),
            subject_id: subject_id.to_string(),
            issuer_id: issuer.to_string(),
            jurisdiction: jurisdiction.to_ascii_uppercase(),
            tier,
            aml_clear,
            issued_at: now,
            expires_at,
            revoked: false,
            revoke_reason: None,
        };
        self.latest_by_subject
            .insert(subject_id.to_string(), attestation_id.clone());
        self.attestations.insert(attestation_id, att.clone());
        Ok(att)
    }

    pub fn revoke_attestation(
        &mut self,
        caller: &str,
        attestation_id: &str,
        reason: &str,
    ) -> Result<(), EnterpriseError> {
        let att = self
            .attestations
            .get_mut(attestation_id)
            .ok_or_else(|| EnterpriseError::NotFound(attestation_id.into()))?;
        if caller != self.admin && caller != att.issuer_id {
            return Err(EnterpriseError::Unauthorized("only issuer or admin can revoke".into()));
        }
        if att.revoked {
            return Err(EnterpriseError::AlreadyExists("attestation already revoked".into()));
        }
        att.revoked = true;
        att.revoke_reason = Some(reason.to_string());
        Ok(())
    }

    /// Checks whether a subject currently holds an active, unrevoked, AML-clear attestation
    /// meeting at least `min_tier`.
    pub fn verify_subject(
        &self,
        subject_id: &str,
        min_tier: KycTier,
        now: u64,
    ) -> Result<&KycAttestation, EnterpriseError> {
        let id = self
            .latest_by_subject
            .get(subject_id)
            .ok_or_else(|| EnterpriseError::NotFound(subject_id.into()))?;
        let att = &self.attestations[id];
        if att.revoked {
            return Err(EnterpriseError::Restricted("attestation has been revoked".into()));
        }
        if now >= att.expires_at {
            return Err(EnterpriseError::Expired(format!("attestation expired at {}", att.expires_at)));
        }
        if !att.aml_clear {
            return Err(EnterpriseError::Restricted("subject did not pass AML screening".into()));
        }
        if att.tier < min_tier {
            return Err(EnterpriseError::Restricted("attestation tier below requirement".into()));
        }
        Ok(att)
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
    fn issues_verifies_expires_and_revokes_shared_attestations() {
        let mut reg = KycUtilityRegistry::new("registry_admin").unwrap();
        reg.authorize_issuer("registry_admin", "bank_verifier").unwrap();

        let att = reg
            .issue_attestation(
                "bank_verifier",
                "corp_001",
                "in",
                KycTier::Institutional,
                true,
                100,
                500,
            )
            .unwrap();

        assert!(reg.verify_subject("corp_001", KycTier::Enhanced, 200).is_ok());
        assert!(matches!(
            reg.verify_subject("corp_001", KycTier::Enhanced, 500),
            Err(EnterpriseError::Expired(_))
        ));

        // Unauthorized caller cannot revoke
        assert!(matches!(
            reg.revoke_attestation("stranger", &att.attestation_id, "bad"),
            Err(EnterpriseError::Unauthorized(_))
        ));

        reg.revoke_attestation("bank_verifier", &att.attestation_id, "periodic review")
            .unwrap();
        assert!(matches!(
            reg.verify_subject("corp_001", KycTier::Basic, 200),
            Err(EnterpriseError::Restricted(_))
        ));
    }
}
