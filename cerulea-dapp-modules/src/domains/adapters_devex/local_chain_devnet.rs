use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "local-chain-devnet",
    title: "Local Chain Devnet",
    raw_category: "DevEx",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "One-click Anvil/Hardhat node with funded accounts.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by local-chain-devnet.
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

/// Local devnet controller tracking running state, block height, and funded accounts.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LocalDevnetEngine {
    pub chain_id: u64,
    pub running: bool,
    pub block_height: u64,
    pub funded_accounts: BTreeMap<String, u128>,
}

impl LocalDevnetEngine {
    pub fn new(chain_id: u64) -> Self {
        Self { chain_id, running: false, block_height: 0, funded_accounts: BTreeMap::new() }
    }

    pub fn start(&mut self) -> Result<(), ModuleError> {
        if self.running { return Err(ModuleError::AlreadyExists("Devnet already running.".into())); }
        self.running = true;
        Ok(())
    }

    pub fn mine_blocks(&mut self, count: u64) -> Result<u64, ModuleError> {
        if !self.running { return Err(ModuleError::InvalidInput("Devnet is stopped.".into())); }
        self.block_height = self.block_height.saturating_add(count);
        Ok(self.block_height)
    }

    pub fn stop(&mut self) { self.running = false; }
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
    fn starts_mines_and_stops_devnet() {
        let mut dn = LocalDevnetEngine::new(31337);
        assert!(dn.mine_blocks(1).is_err());
        dn.start().unwrap();
        assert_eq!(dn.mine_blocks(5).unwrap(), 5);
        dn.stop();
        assert!(dn.mine_blocks(1).is_err());
    }
}
