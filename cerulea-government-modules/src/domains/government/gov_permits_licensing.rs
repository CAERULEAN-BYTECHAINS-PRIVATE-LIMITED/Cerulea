use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "gov-permits-licensing",
    title: "Statutory Permits & Inspection",
    raw_category: "Government",
    domain: "government",
    division: None,
    blurb: "Statutory Permits & Inspection for sovereign Government deployments.",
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Permit { pub permit_id: String, pub holder: String, pub expires_at: u64, pub revoked: bool }

/// Government permits and licensing registry with expiry and revocation checks.
#[derive(Debug, Default)]
pub struct PermitsRegistry {
    permits: BTreeMap<String, Permit>,
}

impl PermitsRegistry {
    pub fn issue(&mut self, permit_id: &str, holder: &str, expires_at: u64) -> Result<(), GovError> {
        if permit_id.trim().is_empty() || holder.trim().is_empty() { return Err(GovError::InvalidInput("permit_id and holder required.".into())); }
        self.permits.insert(permit_id.to_string(), Permit { permit_id: permit_id.to_string(), holder: holder.to_string(), expires_at, revoked: false });
        Ok(())
    }

    pub fn revoke(&mut self, permit_id: &str) -> Result<(), GovError> {
        let p = self.permits.get_mut(permit_id).ok_or_else(|| GovError::NotFound("Permit not found.".into()))?;
        p.revoked = true;
        Ok(())
    }

    pub fn is_valid(&self, permit_id: &str, now: u64) -> bool {
        self.permits.get(permit_id).map(|p| !p.revoked && now <= p.expires_at).unwrap_or(false)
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
    fn checks_permit_expiry_and_revocation() {
        let mut reg = PermitsRegistry::default();
        reg.issue("LIC-1", "corp", 500).unwrap();
        assert!(reg.is_valid("LIC-1", 100));
        assert!(!reg.is_valid("LIC-1", 501));
        reg.revoke("LIC-1").unwrap();
        assert!(!reg.is_valid("LIC-1", 100));
    }
}
