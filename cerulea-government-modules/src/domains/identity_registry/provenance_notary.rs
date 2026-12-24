use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "provenance-notary",
    title: "Provenance Notary",
    raw_category: "Identity & Registry",
    domain: "identity_registry",
    division: Some("govt"),
    blurb: "Hash/timestamp anchor and verification.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Provenance Notary"];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

use crate::types::GovError;

/// Immutable document notarization registry anchoring content hashes with timestamps.
#[derive(Debug, Default)]
pub struct ProvenanceNotary {
    entries: BTreeMap<String, (String, u64)>,
}

impl ProvenanceNotary {
    pub fn notarize(&mut self, doc_hash: &str, notary: &str, timestamp: u64) -> Result<(), GovError> {
        if doc_hash.trim().is_empty() || notary.trim().is_empty() { return Err(GovError::InvalidInput("doc_hash and notary required.".into())); }
        if self.entries.contains_key(doc_hash) { return Err(GovError::AlreadyExists("Document already notarized.".into())); }
        self.entries.insert(doc_hash.to_string(), (notary.to_string(), timestamp));
        Ok(())
    }

    pub fn verify(&self, doc_hash: &str) -> Option<(&str, u64)> {
        self.entries.get(doc_hash).map(|(n, t)| (n.as_str(), *t))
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
    fn notarizes_each_document_hash_once() {
        let mut n = ProvenanceNotary::default();
        n.notarize("0xdoc1", "officer", 100).unwrap();
        assert!(n.notarize("0xdoc1", "other", 200).is_err());
        assert_eq!(n.verify("0xdoc1"), Some(("officer", 100)));
    }
}
