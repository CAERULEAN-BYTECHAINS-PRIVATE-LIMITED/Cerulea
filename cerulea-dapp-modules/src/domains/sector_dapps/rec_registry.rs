use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "rec-registry",
    title: "REC Registry",
    raw_category: "Energy & Environment",
    domain: DappDomain::SectorDapps,
    division: Some("shared"),
    blurb: "Provides Rec Registry records for Renewable Energy Certificates (REC).",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Rec Registry"];

/// Builds the Blueprint fragment contributed by rec-registry.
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
use crate::validator::{require_non_empty, require_positive_u128};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RecCertificate { pub cert_id: String, pub owner: String, pub mwh: u128, pub retired: bool }

/// Renewable Energy Certificate (REC) registry supporting issue, transfer, and retirement.
#[derive(Debug, Default)]
pub struct RecRegistryEngine {
    certs: BTreeMap<String, RecCertificate>,
}

impl RecRegistryEngine {
    pub fn issue(&mut self, cert_id: &str, owner: &str, mwh: u128) -> Result<(), ModuleError> {
        require_non_empty(cert_id, "cert_id")?;
        require_non_empty(owner, "owner")?;
        require_positive_u128(mwh, "mwh")?;
        if self.certs.contains_key(cert_id) { return Err(ModuleError::AlreadyExists("Certificate exists.".into())); }
        self.certs.insert(cert_id.to_string(), RecCertificate { cert_id: cert_id.to_string(), owner: owner.to_string(), mwh, retired: false });
        Ok(())
    }

    pub fn transfer(&mut self, cert_id: &str, from: &str, to: &str) -> Result<(), ModuleError> {
        let c = self.certs.get_mut(cert_id).ok_or_else(|| ModuleError::NotFound("Certificate not found.".into()))?;
        if c.retired { return Err(ModuleError::InvalidInput("Retired REC cannot transfer.".into())); }
        if c.owner != from { return Err(ModuleError::Unauthorized("Sender does not own REC.".into())); }
        c.owner = to.to_string();
        Ok(())
    }

    pub fn retire(&mut self, cert_id: &str, caller: &str) -> Result<(), ModuleError> {
        let c = self.certs.get_mut(cert_id).ok_or_else(|| ModuleError::NotFound("Certificate not found.".into()))?;
        if c.owner != caller { return Err(ModuleError::Unauthorized("Only owner can retire REC.".into())); }
        if c.retired { return Err(ModuleError::AlreadyExists("REC already retired.".into())); }
        c.retired = true;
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
        assert_eq!(frag.domain, DappDomain::SectorDapps);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn issues_transfers_and_retires_rec_once() {
        let mut r = RecRegistryEngine::default();
        r.issue("rec_1", "solar", 10).unwrap();
        r.transfer("rec_1", "solar", "corp").unwrap();
        r.retire("rec_1", "corp").unwrap();
        assert!(r.transfer("rec_1", "corp", "other").is_err());
    }
}
