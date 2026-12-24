use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "pki-ct-ledger",
    title: "PKI CT Ledger",
    raw_category: "Security & Compliance",
    domain: DappDomain::ComplianceSecurityOps,
    division: Some("shared"),
    blurb: "Provides Pki Ct Ledger records for PKI / Certificate Transparency Ledger.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Pki Ct Ledger"];

/// Builds the Blueprint fragment contributed by pki-ct-ledger.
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
pub struct CertificateEntry {
    pub fingerprint: String,
    pub domain: String,
    pub not_after: u64,
    pub revoked: bool,
}

/// Certificate Transparency & PKI ledger supporting append, validity, and revocation.
#[derive(Debug, Default)]
pub struct PkiCtLedger {
    certs: BTreeMap<String, CertificateEntry>,
}

impl PkiCtLedger {
    pub fn log_cert(&mut self, fingerprint: &str, domain: &str, not_after: u64) -> Result<(), ModuleError> {
        require_non_empty(fingerprint, "fingerprint")?;
        require_non_empty(domain, "domain")?;
        if self.certs.contains_key(fingerprint) {
            return Err(ModuleError::AlreadyExists("Certificate fingerprint already logged.".into()));
        }
        self.certs.insert(fingerprint.to_string(), CertificateEntry {
            fingerprint: fingerprint.to_string(),
            domain: domain.to_lowercase(),
            not_after,
            revoked: false,
        });
        Ok(())
    }

    pub fn revoke(&mut self, fingerprint: &str) -> Result<(), ModuleError> {
        let c = self.certs.get_mut(fingerprint).ok_or_else(|| ModuleError::NotFound("Certificate not found.".into()))?;
        c.revoked = true;
        Ok(())
    }

    pub fn is_valid(&self, fingerprint: &str, now: u64) -> bool {
        self.certs.get(fingerprint).map(|c| !c.revoked && now <= c.not_after).unwrap_or(false)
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
    fn logs_validates_expiry_and_revokes_certificates() {
        let mut ledger = PkiCtLedger::default();
        ledger.log_cert("fp_1", "app.cerulea.io", 500).unwrap();
        assert!(ledger.is_valid("fp_1", 100));
        assert!(!ledger.is_valid("fp_1", 501));
        ledger.revoke("fp_1").unwrap();
        assert!(!ledger.is_valid("fp_1", 100));
    }
}
