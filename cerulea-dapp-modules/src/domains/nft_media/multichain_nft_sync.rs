use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "multichain-nft-sync",
    title: "Multi-chain NFT Sync",
    raw_category: "nft-and-media",
    domain: DappDomain::NftMedia,
    division: None,
    blurb: "Mirror and track NFTs across networks.",
    depends_on: &["erc721"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by multichain-nft-sync.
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

/// Mirrors NFT ownership across chains while ignoring stale block updates.
#[derive(Debug, Default)]
pub struct MultichainNftSyncEngine {
    state: BTreeMap<(String, String), (String, u64)>,
}

impl MultichainNftSyncEngine {
    pub fn apply_update(&mut self, chain: &str, token_id: &str, owner: &str, block_num: u64) -> Result<bool, ModuleError> {
        require_non_empty(chain, "chain")?;
        require_non_empty(token_id, "token_id")?;
        require_non_empty(owner, "owner")?;
        let key = (chain.to_string(), token_id.to_string());
        if let Some((_, prev_block)) = self.state.get(&key) {
            if block_num < *prev_block { return Ok(false); }
        }
        self.state.insert(key, (owner.to_string(), block_num));
        Ok(true)
    }

    pub fn owner_on(&self, chain: &str, token_id: &str) -> Option<&str> {
        self.state.get(&(chain.to_string(), token_id.to_string())).map(|(o, _)| o.as_str())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::NftMedia);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn ignores_stale_cross_chain_sync_updates() {
        let mut s = MultichainNftSyncEngine::default();
        assert!(s.apply_update("base", "1", "alice", 100).unwrap());
        assert!(!s.apply_update("base", "1", "old_owner", 90).unwrap());
        assert_eq!(s.owner_on("base", "1"), Some("alice"));
    }
}
