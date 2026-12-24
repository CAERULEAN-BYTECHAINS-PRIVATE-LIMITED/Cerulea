use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "ipfs-pinning-adapter",
    title: "IPFS Pinning Adapter",
    raw_category: "integrations",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Pin and retrieve content via a provider.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by ipfs-pinning-adapter.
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
pub struct PinRecord {
    pub cid: String,
    pub size_bytes: u64,
    pub pinned: bool,
}

/// IPFS pinning adapter enforcing CID validation, storage quota, and unpin accounting.
#[derive(Debug, Default)]
pub struct IpfsPinningEngine {
    quota_bytes: u64,
    used_bytes: u64,
    pins: BTreeMap<String, PinRecord>,
}

impl IpfsPinningEngine {
    pub fn new(quota_bytes: u64) -> Result<Self, ModuleError> {
        if quota_bytes == 0 { return Err(ModuleError::InvalidInput("quota_bytes must be > 0.".into())); }
        Ok(Self { quota_bytes, used_bytes: 0, pins: BTreeMap::new() })
    }

    pub fn pin(&mut self, cid: &str, size_bytes: u64) -> Result<u64, ModuleError> {
        require_non_empty(cid, "cid")?;
        if size_bytes == 0 { return Err(ModuleError::InvalidInput("size_bytes must be > 0.".into())); }
        if self.pins.get(cid).map(|p| p.pinned).unwrap_or(false) {
            return Err(ModuleError::AlreadyExists("CID already pinned.".into()));
        }
        let next = self.used_bytes.checked_add(size_bytes).ok_or_else(|| ModuleError::InvalidInput("Overflow.".into()))?;
        if next > self.quota_bytes {
            return Err(ModuleError::LimitExceeded { current: u128::from(next), limit: u128::from(self.quota_bytes) });
        }
        self.used_bytes = next;
        self.pins.insert(cid.to_string(), PinRecord { cid: cid.to_string(), size_bytes, pinned: true });
        Ok(self.used_bytes)
    }

    pub fn unpin(&mut self, cid: &str) -> Result<u64, ModuleError> {
        let rec = self.pins.get_mut(cid).ok_or_else(|| ModuleError::NotFound("CID not found.".into()))?;
        if !rec.pinned { return Err(ModuleError::InvalidInput("CID already unpinned.".into())); }
        rec.pinned = false;
        self.used_bytes = self.used_bytes.saturating_sub(rec.size_bytes);
        Ok(self.used_bytes)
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
    fn pins_unpins_and_enforces_quota() {
        let mut ipfs = IpfsPinningEngine::new(100).unwrap();
        assert_eq!(ipfs.pin("bafy1", 60).unwrap(), 60);
        assert!(ipfs.pin("bafy2", 50).is_err());
        assert_eq!(ipfs.unpin("bafy1").unwrap(), 0);
        assert_eq!(ipfs.pin("bafy2", 50).unwrap(), 50);
    }
}
