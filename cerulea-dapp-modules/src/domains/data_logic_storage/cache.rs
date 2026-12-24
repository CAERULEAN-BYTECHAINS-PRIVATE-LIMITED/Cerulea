use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "cache",
    title: "Cache",
    raw_category: "data-logic",
    domain: DappDomain::DataLogicStorage,
    division: None,
    blurb: "Low latency reads and rate limiting helpers.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by cache.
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

/// TTL key-value cache with explicit expiry checks and capacity cap.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TtlCacheEngine {
    max_entries: usize,
    entries: BTreeMap<String, (String, u64)>,
}

impl TtlCacheEngine {
    pub fn new(max_entries: usize) -> Result<Self, ModuleError> {
        if max_entries == 0 { return Err(ModuleError::InvalidInput("max_entries must be > 0.".into())); }
        Ok(Self { max_entries, entries: BTreeMap::new() })
    }

    pub fn set(&mut self, key: &str, value: &str, ttl_secs: u64, now: u64) -> Result<(), ModuleError> {
        require_non_empty(key, "key")?;
        if ttl_secs == 0 { return Err(ModuleError::InvalidInput("ttl_secs must be > 0.".into())); }
        self.evict_expired(now);
        if !self.entries.contains_key(key) && self.entries.len() >= self.max_entries {
            return Err(ModuleError::LimitExceeded { current: (self.entries.len() + 1) as u128, limit: self.max_entries as u128 });
        }
        self.entries.insert(key.to_string(), (value.to_string(), now.saturating_add(ttl_secs)));
        Ok(())
    }

    pub fn get(&self, key: &str, now: u64) -> Option<&str> {
        self.entries.get(key).and_then(|(v, exp)| if now <= *exp { Some(v.as_str()) } else { None })
    }

    pub fn evict_expired(&mut self, now: u64) -> usize {
        let before = self.entries.len();
        self.entries.retain(|_, (_, exp)| now <= *exp);
        before - self.entries.len()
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
    fn expires_entries_and_enforces_capacity() {
        let mut c = TtlCacheEngine::new(1).unwrap();
        c.set("k1", "v1", 30, 100).unwrap();
        assert_eq!(c.get("k1", 120), Some("v1"));
        assert!(c.set("k2", "v2", 30, 120).is_err());
        assert_eq!(c.get("k1", 131), None);
        c.set("k2", "v2", 30, 131).unwrap();
        assert_eq!(c.get("k2", 140), Some("v2"));
    }
}
