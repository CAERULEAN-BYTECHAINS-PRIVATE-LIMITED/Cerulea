use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "ent-document-registry",
    title: "Document & Asset Registry",
    raw_category: "Enterprise",
    domain: "enterprise",
    division: Some("enterprise"),
    blurb: "A tamper-proof registry for enterprise documents and assets.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Document Asset Registry"];
pub const ACTIONS: &[&str] = &["register", "append_version", "verify_latest"];

pub const DOCUMENT_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "doc_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "owner", field_type: "address", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "content_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "version", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "anchored_at", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "title", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: true },
    FieldSchema { name: "storage_uri", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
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
pub struct DocumentVersion {
    pub version: u32,
    pub content_hash: String,
    pub anchored_by: String,
    pub anchored_at: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RegisteredDocument {
    pub doc_id: String,
    pub owner: String,
    pub title: String,
    pub versions: Vec<DocumentVersion>,
}

/// Tamper-proof versioned document and asset registry anchoring content hashes.
pub struct DocumentAssetRegistry {
    docs: BTreeMap<String, RegisteredDocument>,
}

impl DocumentAssetRegistry {
    pub fn new() -> Self {
        Self { docs: BTreeMap::new() }
    }

    pub fn register(
        &mut self,
        owner: &str,
        doc_id: &str,
        title: &str,
        content_hash: &str,
        now: u64,
    ) -> Result<(), EnterpriseError> {
        if owner.trim().is_empty() || doc_id.trim().is_empty() || content_hash.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("owner, doc_id, and content_hash required".into()));
        }
        if self.docs.contains_key(doc_id) {
            return Err(EnterpriseError::AlreadyExists(doc_id.into()));
        }
        self.docs.insert(
            doc_id.to_string(),
            RegisteredDocument {
                doc_id: doc_id.to_string(),
                owner: owner.to_string(),
                title: title.to_string(),
                versions: vec![DocumentVersion {
                    version: 1,
                    content_hash: content_hash.to_string(),
                    anchored_by: owner.to_string(),
                    anchored_at: now,
                }],
            },
        );
        Ok(())
    }

    pub fn append_version(
        &mut self,
        caller: &str,
        doc_id: &str,
        content_hash: &str,
        now: u64,
    ) -> Result<u32, EnterpriseError> {
        let doc = self
            .docs
            .get_mut(doc_id)
            .ok_or_else(|| EnterpriseError::NotFound(doc_id.into()))?;
        if caller != doc.owner {
            return Err(EnterpriseError::Unauthorized("only document owner can append versions".into()));
        }
        let next_ver = (doc.versions.len() as u32) + 1;
        doc.versions.push(DocumentVersion {
            version: next_ver,
            content_hash: content_hash.to_string(),
            anchored_by: caller.to_string(),
            anchored_at: now,
        });
        Ok(next_ver)
    }

    pub fn verify_latest(&self, doc_id: &str, content_hash: &str) -> Result<bool, EnterpriseError> {
        let doc = self
            .docs
            .get(doc_id)
            .ok_or_else(|| EnterpriseError::NotFound(doc_id.into()))?;
        Ok(doc
            .versions
            .last()
            .map(|v| v.content_hash == content_hash)
            .unwrap_or(false))
    }
}

impl Default for DocumentAssetRegistry {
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
    fn versions_documents_and_verifies_latest_hash() {
        let mut reg = DocumentAssetRegistry::new();
        reg.register("legal", "msa_1", "Master Agreement", "0xv1", 10).unwrap();
        assert_eq!(reg.append_version("legal", "msa_1", "0xv2", 20).unwrap(), 2);
        assert!(reg.verify_latest("msa_1", "0xv2").unwrap());
        assert!(!reg.verify_latest("msa_1", "0xv1").unwrap());
    }
}
