use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "search-fulltext",
    title: "Full-text Search",
    raw_category: "data-logic",
    domain: DappDomain::DataLogicStorage,
    division: None,
    blurb: "Search indexes for content and profiles.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by search-fulltext.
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

/// Inverted-index full-text search engine supporting indexing, removal, and AND queries.
#[derive(Debug, Default)]
pub struct FulltextSearchEngine {
    index: BTreeMap<String, BTreeSet<String>>,
    docs: BTreeMap<String, String>,
}

fn tokenize(text: &str) -> BTreeSet<String> {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|t| !t.is_empty())
        .map(|t| t.to_lowercase())
        .collect()
}

impl FulltextSearchEngine {
    pub fn upsert_doc(&mut self, doc_id: &str, text: &str) -> Result<(), ModuleError> {
        require_non_empty(doc_id, "doc_id")?;
        self.remove_doc(doc_id);
        for tok in tokenize(text) {
            self.index.entry(tok).or_default().insert(doc_id.to_string());
        }
        self.docs.insert(doc_id.to_string(), text.to_string());
        Ok(())
    }

    pub fn remove_doc(&mut self, doc_id: &str) {
        if let Some(old) = self.docs.remove(doc_id) {
            for tok in tokenize(&old) {
                if let Some(set) = self.index.get_mut(&tok) {
                    set.remove(doc_id);
                }
            }
        }
    }

    pub fn search(&self, query: &str) -> Vec<String> {
        let terms = tokenize(query);
        if terms.is_empty() { return Vec::new(); }
        let mut iter = terms.into_iter();
        let first = match iter.next().and_then(|t| self.index.get(&t)) {
            Some(s) => s.clone(),
            None => return Vec::new(),
        };
        let mut result = first;
        for term in iter {
            match self.index.get(&term) {
                Some(set) => result.retain(|id| set.contains(id)),
                None => return Vec::new(),
            }
        }
        result.into_iter().collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::DataLogicStorage);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn indexes_updates_removes_and_queries_documents() {
        let mut s = FulltextSearchEngine::default();
        s.upsert_doc("d1", "Cerulea Rust Blueprint").unwrap();
        s.upsert_doc("d2", "Cerulea Explorer UI").unwrap();
        assert_eq!(s.search("cerulea rust"), vec!["d1".to_string()]);
        s.remove_doc("d1");
        assert!(s.search("cerulea rust").is_empty());
    }
}
