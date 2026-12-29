use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, GovError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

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
pub const ACTIONS: &[&str] = &["register_did", "resolve_did", "revoke_vc", "is_vc_revoked", "deactivate_did"];

pub const DID_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "did", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "key_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "version", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "deactivated", field_type: "boolean", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "service_endpoint", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
    FieldSchema { name: "holder_email", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

/// DID document and VC status ledger supporting resolution, rotation, deactivation, and revocation.
#[derive(Debug, Default)]
pub struct DidVcLedger {
    dids: BTreeMap<String, (String, u32, bool)>,
    revoked_vcs: BTreeMap<String, bool>,
}

impl DidVcLedger {
    pub fn register_did(&mut self, did: &str, key_hash: &str) -> Result<u32, GovError> {
        if !did.starts_with("did:") || key_hash.trim().is_empty() {
            return Err(GovError::InvalidInput("DID must start with 'did:' and key_hash required.".into()));
        }
        if let Some((_, _, true)) = self.dids.get(did) {
            return Err(GovError::Expired("DID is deactivated.".into()));
        }
        let ver = self.dids.get(did).map(|(_, v, _)| v + 1).unwrap_or(1);
        self.dids.insert(did.to_string(), (key_hash.to_string(), ver, false));
        Ok(ver)
    }

    pub fn resolve_did(&self, did: &str) -> Option<(&str, u32)> {
        self.dids
            .get(did)
            .filter(|(_, _, deactivated)| !deactivated)
            .map(|(k, v, _)| (k.as_str(), *v))
    }

    pub fn deactivate_did(&mut self, did: &str) -> Result<(), GovError> {
        let entry = self.dids.get_mut(did).ok_or_else(|| GovError::NotFound(did.into()))?;
        entry.2 = true;
        Ok(())
    }

    pub fn revoke_vc(&mut self, vc_id: &str) {
        self.revoked_vcs.insert(vc_id.to_string(), true);
    }

    pub fn is_vc_revoked(&self, vc_id: &str) -> bool {
        self.revoked_vcs.get(vc_id).copied().unwrap_or(false)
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
    fn resolves_rotates_deactivates_dids_and_revokes_vcs() {
        let mut l = DidVcLedger::default();
        assert!(l.register_did("bad", "0xk").is_err());
        assert_eq!(l.register_did("did:cerulea:1", "0xk1").unwrap(), 1);
        assert_eq!(l.register_did("did:cerulea:1", "0xk2").unwrap(), 2);
        assert_eq!(l.resolve_did("did:cerulea:1"), Some(("0xk2", 2)));
        l.deactivate_did("did:cerulea:1").unwrap();
        assert_eq!(l.resolve_did("did:cerulea:1"), None);
        assert!(l.register_did("did:cerulea:1", "0xk3").is_err());
        l.revoke_vc("vc_1");
        assert!(l.is_vc_revoked("vc_1"));
    }

    #[test]
    fn keeps_holder_email_in_db_and_did_on_chain() {
        let mut values = BTreeMap::new();
        values.insert("did".into(), "did:cerulea:1".into());
        values.insert("holder_email".into(), "citizen@gov.example".into());
        let (on_chain, db) = route_storage(DID_SCHEMA, &values);
        assert_eq!(on_chain.get("did").map(String::as_str), Some("did:cerulea:1"));
        assert!(!on_chain.contains_key("holder_email"));
        assert_eq!(db.get("did").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert_eq!(db.get("holder_email").map(String::as_str), Some("citizen@gov.example"));
    }
}
