use std::collections::BTreeMap;

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "academic-credential-registry",
    title: "Academic Credential Registry",
    raw_category: "Education",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Open Badges 3.0 and W3C VC-EDU compliant credential registry for degrees, diplomas, transcripts, and micro-credentials with employer verification portal.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["AcademicCredential", "IssuerProfile"];

pub const ACTIONS: &[&str] = &[
    "register_issuer",
    "set_issuer_active",
    "issue_credential",
    "revoke_credential",
    "verify_credential",
    "credentials_for_subject",
    "anchor_record",
];

/// Represents one verifiable record anchored by academic-credential-registry.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for academic-credential-registry.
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

/// Builds the Blueprint fragment contributed by academic-credential-registry.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CredentialStatus {
    Valid,
    Revoked,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct IssuerProfile {
    pub issuer_id: String,
    pub name: String,
    pub accreditation_ref: String,
    pub active: bool,
    pub registered_at: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AcademicCredential {
    pub id: String,
    pub issuer_id: String,
    pub subject_id: String,
    pub credential_type: String,
    pub program_name: String,
    pub attestation_hash: String,
    pub issued_at: u64,
    pub expires_at: Option<u64>,
    pub status: CredentialStatus,
    pub revocation_reason: Option<String>,
}

/// Stateful Open Badges / VC-EDU academic credential registry with issuer accreditation and revocation.
#[derive(Debug, Default)]
pub struct AcademicCredentialRegistryEngine {
    issuers: BTreeMap<String, IssuerProfile>,
    credentials: BTreeMap<String, AcademicCredential>,
}

impl AcademicCredentialRegistryEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn register_issuer(
        &mut self,
        issuer_id: &str,
        name: &str,
        accreditation_ref: &str,
        now: u64,
    ) -> Result<IssuerProfile, ModuleError> {
        require_non_empty(issuer_id, "issuer_id")?;
        require_non_empty(name, "name")?;
        require_non_empty(accreditation_ref, "accreditation_ref")?;
        if self.issuers.contains_key(issuer_id) {
            return Err(ModuleError::AlreadyExists(format!("Issuer '{issuer_id}' already registered.")));
        }
        let profile = IssuerProfile {
            issuer_id: issuer_id.to_string(),
            name: name.to_string(),
            accreditation_ref: accreditation_ref.to_string(),
            active: true,
            registered_at: now,
        };
        self.issuers.insert(issuer_id.to_string(), profile.clone());
        Ok(profile)
    }

    pub fn set_issuer_active(&mut self, issuer_id: &str, active: bool) -> Result<(), ModuleError> {
        let issuer = self
            .issuers
            .get_mut(issuer_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Issuer '{issuer_id}' not found.")))?;
        issuer.active = active;
        Ok(())
    }

    pub fn issue_credential(
        &mut self,
        id: &str,
        issuer_id: &str,
        subject_id: &str,
        credential_type: &str,
        program_name: &str,
        expires_at: Option<u64>,
        now: u64,
    ) -> Result<AcademicCredential, ModuleError> {
        require_non_empty(id, "id")?;
        require_non_empty(subject_id, "subject_id")?;
        require_non_empty(credential_type, "credential_type")?;
        require_non_empty(program_name, "program_name")?;
        let issuer = self
            .issuers
            .get(issuer_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Issuer '{issuer_id}' not found.")))?;
        if !issuer.active {
            return Err(ModuleError::Unauthorized(format!("Issuer '{issuer_id}' is suspended.")));
        }
        if self.credentials.contains_key(id) {
            return Err(ModuleError::AlreadyExists(format!("Credential '{id}' already exists.")));
        }
        let canonical = format!("{id}|{issuer_id}|{subject_id}|{credential_type}|{program_name}|{now}");
        let cred = AcademicCredential {
            id: id.to_string(),
            issuer_id: issuer_id.to_string(),
            subject_id: subject_id.to_string(),
            credential_type: credential_type.to_string(),
            program_name: program_name.to_string(),
            attestation_hash: sha256_hex(canonical.as_bytes()),
            issued_at: now,
            expires_at,
            status: CredentialStatus::Valid,
            revocation_reason: None,
        };
        self.credentials.insert(id.to_string(), cred.clone());
        Ok(cred)
    }

    pub fn revoke_credential(
        &mut self,
        id: &str,
        issuer_id: &str,
        reason: &str,
    ) -> Result<(), ModuleError> {
        let cred = self
            .credentials
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Credential '{id}' not found.")))?;
        if cred.issuer_id != issuer_id {
            return Err(ModuleError::Unauthorized("Only the issuing institution can revoke.".into()));
        }
        if cred.status == CredentialStatus::Revoked {
            return Err(ModuleError::InvalidInput("Credential is already revoked.".into()));
        }
        cred.status = CredentialStatus::Revoked;
        cred.revocation_reason = Some(reason.trim().to_string());
        Ok(())
    }

    pub fn verify_credential(&self, id: &str, now: u64) -> Result<bool, ModuleError> {
        let cred = self
            .credentials
            .get(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Credential '{id}' not found.")))?;
        if cred.status != CredentialStatus::Valid {
            return Ok(false);
        }
        if let Some(exp) = cred.expires_at {
            if now > exp {
                return Ok(false);
            }
        }
        Ok(true)
    }

    pub fn credentials_for_subject(&self, subject_id: &str) -> Vec<&AcademicCredential> {
        self.credentials
            .values()
            .filter(|c| c.subject_id == subject_id)
            .collect()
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
    fn engine_issues_verifies_and_revokes_credentials() {
        let mut engine = AcademicCredentialRegistryEngine::new();
        engine.register_issuer("uni-1", "Example University", "ACC-01", 10).unwrap();
        let cred = engine
            .issue_credential("cred-1", "uni-1", "student-1", "Degree", "B.Sc CS", Some(500), 20)
            .unwrap();
        assert_eq!(cred.attestation_hash.len(), 64);
        assert!(engine.verify_credential("cred-1", 100).unwrap());
        assert!(!engine.verify_credential("cred-1", 501).unwrap());
        assert_eq!(engine.credentials_for_subject("student-1").len(), 1);
        assert!(engine.revoke_credential("cred-1", "uni-2", "wrong issuer").is_err());
        engine.revoke_credential("cred-1", "uni-1", "issued in error").unwrap();
        assert!(!engine.verify_credential("cred-1", 100).unwrap());
    }
}
