use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "stablecoin-treasury",
    title: "Stablecoin Treasury",
    raw_category: "defi-finance",
    domain: DappDomain::DefiFinance,
    division: None,
    blurb: "Manage stable reserves and policy actions.",
    depends_on: &["treasury"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by stablecoin-treasury.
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
use crate::validator::{require_non_empty, require_positive_u128};

/// Multi-asset stablecoin reserve treasury with allocation tracking and withdraw checks.
#[derive(Debug, Default)]
pub struct StablecoinTreasury {
    reserves: BTreeMap<String, u128>,
}

impl StablecoinTreasury {
    pub fn deposit(&mut self, asset: &str, amount: u128) -> Result<u128, ModuleError> {
        require_non_empty(asset, "asset")?;
        require_positive_u128(amount, "amount")?;
        let next = self.balance(asset).saturating_add(amount);
        self.reserves.insert(asset.to_string(), next);
        Ok(next)
    }

    pub fn withdraw(&mut self, asset: &str, amount: u128) -> Result<u128, ModuleError> {
        let avail = self.balance(asset);
        if avail < amount { return Err(ModuleError::InsufficientBalance { available: avail, required: amount }); }
        let next = avail - amount;
        self.reserves.insert(asset.to_string(), next);
        Ok(next)
    }

    pub fn balance(&self, asset: &str) -> u128 { self.reserves.get(asset).copied().unwrap_or(0) }
    pub fn total_reserves(&self) -> u128 { self.reserves.values().copied().sum() }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::DefiFinance);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn tracks_multi_asset_reserves() {
        let mut tr = StablecoinTreasury::default();
        tr.deposit("USDC", 500).unwrap();
        tr.deposit("TBILL", 1_500).unwrap();
        assert_eq!(tr.total_reserves(), 2_000);
        assert_eq!(tr.withdraw("USDC", 200).unwrap(), 300);
        assert!(tr.withdraw("USDC", 400).is_err());
    }
}
