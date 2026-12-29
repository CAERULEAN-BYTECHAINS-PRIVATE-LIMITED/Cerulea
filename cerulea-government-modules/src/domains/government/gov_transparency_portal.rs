use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, GovError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "govt-transparency-portal",
    title: "Public Transparency Portal Feed",
    raw_category: "Government",
    domain: "government",
    division: None,
    blurb: "Public Transparency Portal Feed for sovereign Government deployments.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];
pub const ACTIONS: &[&str] = &["publish_disclosure", "verify_disclosure", "by_department", "all_disclosures"];

pub const DISCLOSURE_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "department", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "doc_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "summary", field_type: "text", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "published_by", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "attachment_url", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: false },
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
pub struct PublicDisclosure {
    pub id: String,
    pub department: String,
    pub summary: String,
    pub doc_hash: String,
}

/// Open public-records transparency portal storing immutable published disclosures.
#[derive(Debug, Default)]
pub struct TransparencyPortal {
    disclosures: BTreeMap<String, PublicDisclosure>,
}

impl TransparencyPortal {
    pub fn publish(&mut self, id: &str, department: &str, summary: &str, doc_hash: &str) -> Result<(), GovError> {
        if id.trim().is_empty() || department.trim().is_empty() || doc_hash.trim().is_empty() {
            return Err(GovError::InvalidInput("id, department, and doc_hash required.".into()));
        }
        if self.disclosures.contains_key(id) {
            return Err(GovError::AlreadyExists("Disclosure already published.".into()));
        }
        self.disclosures.insert(
            id.to_string(),
            PublicDisclosure {
                id: id.to_string(),
                department: department.to_string(),
                summary: summary.to_string(),
                doc_hash: doc_hash.to_string(),
            },
        );
        Ok(())
    }

    pub fn verify_disclosure(&self, id: &str, expected_hash: &str) -> bool {
        self.disclosures
            .get(id)
            .map(|d| d.doc_hash == expected_hash)
            .unwrap_or(false)
    }

    pub fn by_department(&self, dept: &str) -> Vec<&PublicDisclosure> {
        self.disclosures.values().filter(|d| d.department == dept).collect()
    }

    pub fn all_disclosures(&self) -> Vec<&PublicDisclosure> {
        self.disclosures.values().collect()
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
    fn publishes_and_verifies_immutable_disclosures() {
        let mut p = TransparencyPortal::default();
        p.publish("d1", "finance", "Q1 Budget", "0xh1").unwrap();
        assert!(p.publish("d1", "finance", "Tamper", "0xh2").is_err());
        assert!(p.verify_disclosure("d1", "0xh1"));
        assert!(!p.verify_disclosure("d1", "0xh2"));
        assert_eq!(p.by_department("finance").len(), 1);
        assert_eq!(p.all_disclosures().len(), 1);
    }

    #[test]
    fn routes_doc_hash_on_chain_and_summary_to_db() {
        let mut values = BTreeMap::new();
        values.insert("doc_hash".into(), "0xbudget".into());
        values.insert("summary".into(), "Q1 Budget Breakdown".into());
        let (on_chain, db) = route_storage(DISCLOSURE_SCHEMA, &values);
        assert_eq!(on_chain.get("doc_hash").map(String::as_str), Some("0xbudget"));
        assert!(!on_chain.contains_key("summary"));
        assert_eq!(db.get("doc_hash").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert_eq!(db.get("summary").map(String::as_str), Some("Q1 Budget Breakdown"));
    }
}
