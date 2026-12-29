use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, GovError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "govt-esign",
    title: "eSign / Digital Signature",
    raw_category: "Government",
    domain: "government",
    division: Some("government"),
    blurb: "Legally-binding digital signatures on on-chain records and approvals.",
    depends_on: &["did-vc-ledger"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Esign Digital Signature"];
pub const ACTIONS: &[&str] = &["create_envelope", "sign_envelope", "get_envelope"];

pub const ESIGN_ENVELOPE_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "document_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "completed", field_type: "boolean", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "expires_at", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "document_uri", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
    FieldSchema { name: "signer_emails", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: true },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SignatureEnvelope {
    pub envelope_id: String,
    pub document_hash: String,
    pub required_signers: BTreeSet<String>,
    pub signatures: BTreeMap<String, (String, u64)>,
    pub completed: bool,
    pub expires_at: u64,
}

/// Manages legally-binding multi-signer digital signature envelopes with expiry checks.
pub struct EsignDigitalSignatureEngine {
    envelopes: BTreeMap<String, SignatureEnvelope>,
}

impl EsignDigitalSignatureEngine {
    pub fn new() -> Self {
        Self { envelopes: BTreeMap::new() }
    }

    pub fn create_envelope(
        &mut self,
        envelope_id: &str,
        document_hash: &str,
        required_signers: &[&str],
        now: u64,
        expires_at: u64,
    ) -> Result<(), GovError> {
        if envelope_id.trim().is_empty() || document_hash.trim().is_empty() || required_signers.is_empty() {
            return Err(GovError::InvalidInput("envelope_id, document_hash, and signers required".into()));
        }
        if expires_at <= now {
            return Err(GovError::InvalidInput("expires_at must be in the future".into()));
        }
        if self.envelopes.contains_key(envelope_id) {
            return Err(GovError::AlreadyExists(envelope_id.into()));
        }
        self.envelopes.insert(
            envelope_id.to_string(),
            SignatureEnvelope {
                envelope_id: envelope_id.to_string(),
                document_hash: document_hash.to_string(),
                required_signers: required_signers.iter().map(|s| (*s).to_string()).collect(),
                signatures: BTreeMap::new(),
                completed: false,
                expires_at,
            },
        );
        Ok(())
    }

    pub fn sign(
        &mut self,
        signer: &str,
        envelope_id: &str,
        signature_hex: &str,
        now: u64,
    ) -> Result<bool, GovError> {
        let env = self
            .envelopes
            .get_mut(envelope_id)
            .ok_or_else(|| GovError::NotFound(envelope_id.into()))?;
        if now >= env.expires_at {
            return Err(GovError::Expired("signature envelope expired".into()));
        }
        if !env.required_signers.contains(signer) {
            return Err(GovError::Unauthorized("caller is not a required signer".into()));
        }
        if signature_hex.trim().is_empty() {
            return Err(GovError::InvalidInput("signature_hex is required".into()));
        }
        if env.signatures.contains_key(signer) {
            return Err(GovError::AlreadyExists("signer already signed".into()));
        }
        env.signatures.insert(signer.to_string(), (signature_hex.to_string(), now));
        if env.signatures.len() == env.required_signers.len() {
            env.completed = true;
        }
        Ok(env.completed)
    }

    pub fn envelope(&self, envelope_id: &str) -> Option<&SignatureEnvelope> {
        self.envelopes.get(envelope_id)
    }
}

impl Default for EsignDigitalSignatureEngine {
    fn default() -> Self {
        Self::new()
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
    fn collects_required_signatures_before_expiry() {
        let mut eng = EsignDigitalSignatureEngine::new();
        eng.create_envelope("env_1", "0xdoc1", &["officer_a", "officer_b"], 100, 300)
            .unwrap();
        assert!(!eng.sign("officer_a", "env_1", "0xsig_a", 120).unwrap());
        assert!(matches!(
            eng.sign("officer_a", "env_1", "0xsig_dup", 121),
            Err(GovError::AlreadyExists(_))
        ));
        assert!(matches!(
            eng.sign("officer_b", "env_1", "0xsig_b", 300),
            Err(GovError::Expired(_))
        ));
        assert!(eng.sign("officer_b", "env_1", "0xsig_b", 200).unwrap());
        assert!(eng.envelope("env_1").unwrap().completed);
    }
}
