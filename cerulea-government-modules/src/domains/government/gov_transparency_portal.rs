use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec};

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
pub struct PublicDisclosure { pub id: String, pub department: String, pub summary: String, pub doc_hash: String }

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
        if self.disclosures.contains_key(id) { return Err(GovError::AlreadyExists("Disclosure already published.".into())); }
        self.disclosures.insert(id.to_string(), PublicDisclosure { id: id.to_string(), department: department.to_string(), summary: summary.to_string(), doc_hash: doc_hash.to_string() });
        Ok(())
    }

    pub fn by_department(&self, dept: &str) -> Vec<&PublicDisclosure> {
        self.disclosures.values().filter(|d| d.department == dept).collect()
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
    fn publishes_immutable_disclosures_by_department() {
        let mut p = TransparencyPortal::default();
        p.publish("d1", "finance", "Q1 Budget", "0xh1").unwrap();
        assert!(p.publish("d1", "finance", "Tamper", "0xh2").is_err());
        assert_eq!(p.by_department("finance").len(), 1);
    }
}
