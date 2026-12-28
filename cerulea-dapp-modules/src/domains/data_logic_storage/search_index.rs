use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "search-index",
    title: "Search Index",
    raw_category: "Data & Logic",
    domain: DappDomain::DataLogicStorage,
    division: None,
    blurb: "Full-text search with incremental indexing.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub const ACTIONS: &[&str] = &[
    "index_document",
    "remove_document",
    "query_index",
    "get_document",
    "reindex_all",
];

/// Builds the Blueprint fragment contributed by search-index.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

pub use super::search_fulltext::FulltextSearchEngine;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct IndexedDocument {
    pub id: String,
    pub source: String,
    pub content: String,
    pub tags: Vec<String>,
    pub updated_at: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SearchHit {
    pub doc_id: String,
    pub source: String,
    pub score: usize,
}

fn tokenize(text: &str) -> Vec<String> {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|tok| !tok.is_empty())
        .map(|tok| tok.to_ascii_lowercase())
        .collect()
}

/// Stateful incremental inverted search index supporting source filtering, tags, and removal.
#[derive(Debug, Default)]
pub struct SearchIndexEngine {
    documents: BTreeMap<String, IndexedDocument>,
    inverted: BTreeMap<String, BTreeSet<String>>,
    term_counts: BTreeMap<String, BTreeMap<String, usize>>,
}

impl SearchIndexEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn index_document(
        &mut self,
        id: &str,
        source: &str,
        content: &str,
        tags: Vec<String>,
        now: u64,
    ) -> Result<(), ModuleError> {
        let id = id.trim();
        let source = source.trim();
        if id.is_empty() || source.is_empty() {
            return Err(ModuleError::InvalidInput("Document id and source are required.".into()));
        }
        if self.documents.contains_key(id) {
            self.remove_tokens(id);
        }
        let mut counts: BTreeMap<String, usize> = BTreeMap::new();
        for tok in tokenize(content) {
            *counts.entry(tok.clone()).or_insert(0) += 1;
            self.inverted.entry(tok).or_default().insert(id.to_string());
        }
        for tag in &tags {
            for tok in tokenize(tag) {
                *counts.entry(tok.clone()).or_insert(0) += 2;
                self.inverted.entry(tok).or_default().insert(id.to_string());
            }
        }
        self.term_counts.insert(id.to_string(), counts);
        self.documents.insert(
            id.to_string(),
            IndexedDocument {
                id: id.to_string(),
                source: source.to_string(),
                content: content.to_string(),
                tags,
                updated_at: now,
            },
        );
        Ok(())
    }

    pub fn remove_document(&mut self, id: &str) -> Result<IndexedDocument, ModuleError> {
        let doc = self
            .documents
            .remove(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Document '{id}' not found.")))?;
        self.remove_tokens(id);
        Ok(doc)
    }

    pub fn query_index(&self, query: &str, source_filter: Option<&str>, limit: usize) -> Vec<SearchHit> {
        let tokens = tokenize(query);
        if tokens.is_empty() {
            return Vec::new();
        }
        let mut scores: BTreeMap<String, usize> = BTreeMap::new();
        for tok in tokens {
            if let Some(doc_ids) = self.inverted.get(&tok) {
                for doc_id in doc_ids {
                    if let Some(doc) = self.documents.get(doc_id) {
                        if source_filter.map(|s| s == doc.source).unwrap_or(true) {
                            let weight = self
                                .term_counts
                                .get(doc_id)
                                .and_then(|m| m.get(&tok))
                                .copied()
                                .unwrap_or(1);
                            *scores.entry(doc_id.clone()).or_insert(0) += weight;
                        }
                    }
                }
            }
        }
        let mut hits: Vec<SearchHit> = scores
            .into_iter()
            .filter_map(|(doc_id, score)| {
                self.documents.get(&doc_id).map(|doc| SearchHit {
                    doc_id,
                    source: doc.source.clone(),
                    score,
                })
            })
            .collect();
        hits.sort_by(|a, b| b.score.cmp(&a.score).then_with(|| a.doc_id.cmp(&b.doc_id)));
        if limit > 0 {
            hits.truncate(limit);
        }
        hits
    }

    pub fn get_document(&self, id: &str) -> Option<&IndexedDocument> {
        self.documents.get(id)
    }

    pub fn reindex_all(&mut self) -> usize {
        self.inverted.clear();
        self.term_counts.clear();
        let docs: Vec<(String, String, Vec<String>)> = self
            .documents
            .values()
            .map(|d| (d.id.clone(), d.content.clone(), d.tags.clone()))
            .collect();
        for (id, content, tags) in docs {
            let mut counts: BTreeMap<String, usize> = BTreeMap::new();
            for tok in tokenize(&content) {
                *counts.entry(tok.clone()).or_insert(0) += 1;
                self.inverted.entry(tok).or_default().insert(id.clone());
            }
            for tag in &tags {
                for tok in tokenize(tag) {
                    *counts.entry(tok.clone()).or_insert(0) += 2;
                    self.inverted.entry(tok).or_default().insert(id.clone());
                }
            }
            self.term_counts.insert(id, counts);
        }
        self.documents.len()
    }

    fn remove_tokens(&mut self, doc_id: &str) {
        if let Some(counts) = self.term_counts.remove(doc_id) {
            for tok in counts.keys() {
                if let Some(set) = self.inverted.get_mut(tok) {
                    set.remove(doc_id);
                    if set.is_empty() {
                        self.inverted.remove(tok);
                    }
                }
            }
        }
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
        assert!(!frag.action_names.is_empty());
    }

    #[test]
    fn reuses_incremental_fulltext_index() {
        let mut idx = FulltextSearchEngine::default();
        idx.upsert_doc("doc_1", "Incremental search indexing").unwrap();
        assert_eq!(idx.search("incremental"), vec!["doc_1".to_string()]);
    }

    #[test]
    fn engine_indexes_ranks_filters_and_removes_documents() {
        let mut engine = SearchIndexEngine::new();
        engine
            .index_document("d1", "proposals", "Treasury grant allocation", vec!["governance".into()], 1)
            .unwrap();
        engine
            .index_document("d2", "docs", "Treasury guide", vec!["treasury".into()], 2)
            .unwrap();
        let hits = engine.query_index("treasury", None, 10);
        assert_eq!(hits[0].doc_id, "d2");
        let filtered = engine.query_index("treasury", Some("proposals"), 10);
        assert_eq!(filtered.len(), 1);
        assert_eq!(filtered[0].doc_id, "d1");
        engine.remove_document("d1").unwrap();
        assert!(engine.query_index("governance", None, 10).is_empty());
        assert_eq!(engine.reindex_all(), 1);
    }
}
