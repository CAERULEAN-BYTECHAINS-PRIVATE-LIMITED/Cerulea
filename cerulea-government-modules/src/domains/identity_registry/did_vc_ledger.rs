use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "did-vc-ledger",
    title: "DID/VC Ledger",
    raw_category: "Identity & Registry",
    domain: "identity_registry",
    division: Some("govt"),
    blurb: "Decentralized identifiers and verifiable credentials.",
    depends_on: &["rpc"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Did Vc Ledger"];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

use crate::types::GovError;

/// DID document and VC status ledger supporting resolution, rotation, and revocation.
#[derive(Debug, Default)]
pub struct DidVcLedger {
    dids: BTreeMap<String, (String, u32)>,
    revoked_vcs: BTreeMap<String, bool>,
}

impl DidVcLedger {
    pub fn register_did(&mut self, did: &str, key_hash: &str) -> Result<u32, GovError> {
        if !did.starts_with("did:") { return Err(GovError::InvalidInput("DID must start with 'did:'.".into())); }
        let ver = self.dids.get(did).map(|(_, v)| v + 1).unwrap_or(1);
        self.dids.insert(did.to_string(), (key_hash.to_string(), ver));
        Ok(ver)
    }

    pub fn resolve_did(&self, did: &str) -> Option<(&str, u32)> {
        self.dids.get(did).map(|(k, v)| (k.as_str(), *v))
    }

    pub fn revoke_vc(&mut self, vc_id: &str) { self.revoked_vcs.insert(vc_id.to_string(), true); }
    pub fn is_vc_revoked(&self, vc_id: &str) -> bool { self.revoked_vcs.get(vc_id).copied().unwrap_or(false) }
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
    fn resolves_rotates_dids_and_revokes_vcs() {
        let mut l = DidVcLedger::default();
        assert!(l.register_did("bad", "0xk").is_err());
        assert_eq!(l.register_did("did:cerulea:1", "0xk1").unwrap(), 1);
        assert_eq!(l.register_did("did:cerulea:1", "0xk2").unwrap(), 2);
        assert_eq!(l.resolve_did("did:cerulea:1"), Some(("0xk2", 2)));
        l.revoke_vc("vc_1");
        assert!(l.is_vc_revoked("vc_1"));
    }
}
