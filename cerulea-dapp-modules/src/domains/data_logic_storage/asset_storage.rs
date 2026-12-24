use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "asset-storage",
    title: "Asset Storage (S3/Local)",
    raw_category: "Storage",
    domain: DappDomain::DataLogicStorage,
    division: None,
    blurb: "Store files with signed upload/download.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by asset-storage.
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StoredObject {
    pub key: String,
    pub owner: String,
    pub content_type: String,
    pub size_bytes: u64,
    pub sha256: String,
}

/// Asset storage engine enforcing quota, key uniqueness, ownership delete, and metadata checks.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AssetStorageEngine {
    quota_bytes: u64,
    used_bytes: u64,
    objects: BTreeMap<String, StoredObject>,
}

impl AssetStorageEngine {
    pub fn new(quota_bytes: u64) -> Result<Self, ModuleError> {
        if quota_bytes == 0 { return Err(ModuleError::InvalidInput("quota_bytes must be > 0.".into())); }
        Ok(Self { quota_bytes, used_bytes: 0, objects: BTreeMap::new() })
    }

    pub fn put(&mut self, owner: &str, key: &str, content_type: &str, size_bytes: u64, sha256: &str) -> Result<u64, ModuleError> {
        require_non_empty(owner, "owner")?;
        require_non_empty(key, "key")?;
        require_non_empty(content_type, "content_type")?;
        require_non_empty(sha256, "sha256")?;
        if size_bytes == 0 { return Err(ModuleError::InvalidInput("size_bytes must be > 0.".into())); }
        let prev_size = self.objects.get(key).map(|o| o.size_bytes).unwrap_or(0);
        let next_used = self.used_bytes.saturating_sub(prev_size).checked_add(size_bytes).ok_or_else(|| ModuleError::InvalidInput("Overflow.".into()))?;
        if next_used > self.quota_bytes {
            return Err(ModuleError::LimitExceeded { current: u128::from(next_used), limit: u128::from(self.quota_bytes) });
        }
        self.used_bytes = next_used;
        self.objects.insert(key.to_string(), StoredObject {
            key: key.to_string(),
            owner: owner.to_string(),
            content_type: content_type.to_string(),
            size_bytes,
            sha256: sha256.to_string(),
        });
        Ok(self.used_bytes)
    }

    pub fn delete(&mut self, caller: &str, key: &str) -> Result<(), ModuleError> {
        let obj = self.objects.get(key).ok_or_else(|| ModuleError::NotFound("Object not found.".into()))?;
        if obj.owner != caller { return Err(ModuleError::Unauthorized("Only object owner can delete.".into())); }
        let size = obj.size_bytes;
        self.objects.remove(key);
        self.used_bytes = self.used_bytes.saturating_sub(size);
        Ok(())
    }

    pub fn get(&self, key: &str) -> Option<&StoredObject> { self.objects.get(key) }
    pub fn used_bytes(&self) -> u64 { self.used_bytes }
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
    fn enforces_quota_and_owner_delete() {
        let mut s = AssetStorageEngine::new(100).unwrap();
        assert_eq!(s.put("alice", "a.png", "image/png", 60, "0xh1").unwrap(), 60);
        assert!(s.put("alice", "b.png", "image/png", 50, "0xh2").is_err());
        assert!(s.delete("bob", "a.png").is_err());
        s.delete("alice", "a.png").unwrap();
        assert_eq!(s.used_bytes(), 0);
    }
}
