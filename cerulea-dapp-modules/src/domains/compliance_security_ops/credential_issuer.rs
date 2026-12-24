use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "credential-issuer",
    title: "Credential Issuer",
    raw_category: "Security & Compliance",
    domain: DappDomain::ComplianceSecurityOps,
    division: Some("dapps"),
    blurb: "Provides Credential Issuer records for Education & Certificates.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Credential Issuer"];

/// Builds the Blueprint fragment contributed by credential-issuer.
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
pub struct VerifiableCredential {
    pub id: String,
    pub subject: String,
    pub issuer: String,
    pub claim_hash: String,
    pub expires_at: u64,
    pub revoked: bool,
}

/// Issues, verifies expiry, and revokes verifiable credentials.
#[derive(Debug, Default)]
pub struct CredentialIssuerEngine {
    credentials: BTreeMap<String, VerifiableCredential>,
}

impl CredentialIssuerEngine {
    pub fn issue(&mut self, id: &str, subject: &str, issuer: &str, claim_hash: &str, expires_at: u64) -> Result<(), ModuleError> {
        require_non_empty(id, "id")?;
        require_non_empty(subject, "subject")?;
        require_non_empty(issuer, "issuer")?;
        require_non_empty(claim_hash, "claim_hash")?;
        if self.credentials.contains_key(id) { return Err(ModuleError::AlreadyExists("Credential exists.".into())); }
        self.credentials.insert(id.to_string(), VerifiableCredential {
            id: id.to_string(),
            subject: subject.to_string(),
            issuer: issuer.to_string(),
            claim_hash: claim_hash.to_string(),
            expires_at,
            revoked: false,
        });
        Ok(())
    }

    pub fn revoke(&mut self, caller: &str, id: &str) -> Result<(), ModuleError> {
        let cred = self.credentials.get_mut(id).ok_or_else(|| ModuleError::NotFound("Credential not found.".into()))?;
        if cred.issuer != caller { return Err(ModuleError::Unauthorized("Only issuer can revoke.".into())); }
        cred.revoked = true;
        Ok(())
    }

    pub fn is_valid(&self, id: &str, now: u64) -> bool {
        self.credentials.get(id).map(|c| !c.revoked && now <= c.expires_at).unwrap_or(false)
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
    fn issues_checks_expiry_and_revokes_only_by_issuer() {
        let mut eng = CredentialIssuerEngine::default();
        eng.issue("c1", "alice", "uni", "0xhash", 100).unwrap();
        assert!(eng.is_valid("c1", 50));
        assert!(!eng.is_valid("c1", 101));
        assert!(eng.revoke("other", "c1").is_err());
        eng.revoke("uni", "c1").unwrap();
        assert!(!eng.is_valid("c1", 50));
    }
}
