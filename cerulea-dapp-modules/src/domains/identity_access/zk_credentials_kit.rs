use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "zk-credentials-kit",
    title: "ZK Credentials Kit",
    raw_category: "Privacy & Identity",
    domain: DappDomain::IdentityAccess,
    division: None,
    blurb: "Verify claims without revealing raw identity data.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by zk-credentials-kit.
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
pub struct ZkCredential {
    pub credential_id: String,
    pub issuer: String,
    pub claim_commitment: String,
    pub revoked: bool,
}

#[derive(Debug, Default)]
pub struct ZkCredentialRegistry {
    credentials: BTreeMap<String, ZkCredential>,
}

impl ZkCredentialRegistry {
    pub fn issue(
        &mut self,
        credential_id: &str,
        issuer: &str,
        claim_commitment: &str,
    ) -> Result<(), ModuleError> {
        require_non_empty(credential_id, "credential_id")?;
        require_non_empty(issuer, "issuer")?;
        require_non_empty(claim_commitment, "claim_commitment")?;
        if self.credentials.contains_key(credential_id) {
            return Err(ModuleError::AlreadyExists("Credential already exists".into()));
        }
        self.credentials.insert(
            credential_id.to_string(),
            ZkCredential {
                credential_id: credential_id.to_string(),
                issuer: issuer.to_string(),
                claim_commitment: claim_commitment.to_string(),
                revoked: false,
            },
        );
        Ok(())
    }

    pub fn revoke(&mut self, credential_id: &str) -> Result<(), ModuleError> {
        let cred = self
            .credentials
            .get_mut(credential_id)
            .ok_or_else(|| ModuleError::NotFound("Credential not found".into()))?;
        cred.revoked = true;
        Ok(())
    }

    pub fn is_active(&self, credential_id: &str) -> bool {
        self.credentials
            .get(credential_id)
            .map(|c| !c.revoked)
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
        assert_eq!(frag.domain, DappDomain::IdentityAccess);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn issues_and_revokes_zk_credentials() {
        let mut reg = ZkCredentialRegistry::default();
        reg.issue("cred_1", "gov_issuer", "0xhash").unwrap();
        assert!(reg.is_active("cred_1"));
        assert!(reg.issue("cred_1", "gov_issuer", "0xhash").is_err());
        reg.revoke("cred_1").unwrap();
        assert!(!reg.is_active("cred_1"));
    }
}
