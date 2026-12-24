use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "onchain-data",
    title: "On-chain Data Models",
    raw_category: "data-logic",
    domain: DappDomain::DataLogicStorage,
    division: None,
    blurb: "Reusable storage patterns and mappers.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by onchain-data.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use crate::types::ModuleError;
use crate::validator::require_non_empty;

/// Collection-scoped record store with deterministic version counter and soft delete.
#[derive(Debug, Default)]
pub struct OnchainDataEngine {
    records: BTreeMap<(String, String), (u64, String, bool)>,
}

impl OnchainDataEngine {
    pub fn put(&mut self, collection: &str, key: &str, payload: &str) -> Result<u64, ModuleError> {
        require_non_empty(collection, "collection")?;
        require_non_empty(key, "key")?;
        require_non_empty(payload, "payload")?;
        let next_ver = self.records.get(&(collection.to_string(), key.to_string())).map(|(v, _, _)| v + 1).unwrap_or(1);
        self.records.insert((collection.to_string(), key.to_string()), (next_ver, payload.to_string(), false));
        Ok(next_ver)
    }

    pub fn get(&self, collection: &str, key: &str) -> Option<(u64, &str)> {
        self.records.get(&(collection.to_string(), key.to_string())).and_then(|(v, p, del)| if *del { None } else { Some((*v, p.as_str())) })
    }

    pub fn delete(&mut self, collection: &str, key: &str) -> Result<(), ModuleError> {
        let rec = self.records.get_mut(&(collection.to_string(), key.to_string())).ok_or_else(|| ModuleError::NotFound("Record not found.".into()))?;
        rec.2 = true;
        Ok(())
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
    fn versions_and_soft_deletes_collection_records() {
        let mut db = OnchainDataEngine::default();
        assert_eq!(db.put("users", "u1", "{a:1}").unwrap(), 1);
        assert_eq!(db.put("users", "u1", "{a:2}").unwrap(), 2);
        assert_eq!(db.get("users", "u1"), Some((2, "{a:2}")));
        db.delete("users", "u1").unwrap();
        assert_eq!(db.get("users", "u1"), None);
    }
}
