use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "document-signing",
    title: "Document Signing",
    raw_category: "Integrations",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Capture signatures for agreements and workflows.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by document-signing.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use std::collections::BTreeSet;

use crate::types::ModuleError;
use crate::validator::require_non_empty;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Agreement {
    pub doc_id: String,
    pub doc_hash: String,
    pub required_signers: BTreeSet<String>,
    pub signatures: BTreeMap<String, String>,
    pub executed: bool,
}

/// Multi-party document signing workflow enforcing required signers and completion.
#[derive(Debug, Default)]
pub struct DocumentSigningEngine {
    docs: BTreeMap<String, Agreement>,
}

impl DocumentSigningEngine {
    pub fn create(&mut self, doc_id: &str, doc_hash: &str, signers: &[&str]) -> Result<(), ModuleError> {
        require_non_empty(doc_id, "doc_id")?;
        require_non_empty(doc_hash, "doc_hash")?;
        if signers.is_empty() { return Err(ModuleError::InvalidInput("At least one signer required.".into())); }
        self.docs.insert(doc_id.to_string(), Agreement {
            doc_id: doc_id.to_string(),
            doc_hash: doc_hash.to_string(),
            required_signers: signers.iter().map(|s| (*s).to_string()).collect(),
            signatures: BTreeMap::new(),
            executed: false,
        });
        Ok(())
    }

    pub fn sign(&mut self, doc_id: &str, signer: &str, sig_hash: &str) -> Result<bool, ModuleError> {
        require_non_empty(sig_hash, "sig_hash")?;
        let doc = self.docs.get_mut(doc_id).ok_or_else(|| ModuleError::NotFound("Agreement not found.".into()))?;
        if !doc.required_signers.contains(signer) { return Err(ModuleError::Unauthorized("Signer not listed.".into())); }
        if doc.signatures.contains_key(signer) { return Err(ModuleError::AlreadyExists("Already signed.".into())); }
        doc.signatures.insert(signer.to_string(), sig_hash.to_string());
        if doc.signatures.len() == doc.required_signers.len() { doc.executed = true; }
        Ok(doc.executed)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::AdaptersDevex);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn collects_required_signatures_and_completes() {
        let mut eng = DocumentSigningEngine::default();
        eng.create("doc1", "0xhash", &["alice", "bob"]).unwrap();
        assert!(eng.sign("doc1", "eve", "0xsig").is_err());
        assert!(!eng.sign("doc1", "alice", "0xs1").unwrap());
        assert!(eng.sign("doc1", "alice", "0xs1").is_err());
        assert!(eng.sign("doc1", "bob", "0xs2").unwrap());
    }
}
