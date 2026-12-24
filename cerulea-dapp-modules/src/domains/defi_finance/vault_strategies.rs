use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "vault-strategies",
    title: "Vault Strategies",
    raw_category: "defi-finance",
    domain: DappDomain::DefiFinance,
    division: None,
    blurb: "Plug-in strategies for ERC-4626 vaults.",
    depends_on: &["erc4626"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by vault-strategies.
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StrategyAllocation { pub strategy_id: String, pub weight_bps: u16, pub active: bool }

/// Strategy allocator ensuring active weights sum to <= 10_000 bps.
#[derive(Debug, Default)]
pub struct VaultStrategyRouter {
    strategies: BTreeMap<String, StrategyAllocation>,
}

impl VaultStrategyRouter {
    pub fn set_strategy(&mut self, strategy_id: &str, weight_bps: u16, active: bool) -> Result<(), ModuleError> {
        let mut total: u32 = self
            .strategies
            .values()
            .filter(|s| s.active && s.strategy_id != strategy_id)
            .map(|s| u32::from(s.weight_bps))
            .sum();
        if active { total += u32::from(weight_bps); }
        if total > 10_000 {
            return Err(ModuleError::LimitExceeded { current: u128::from(total), limit: 10_000 });
        }
        self.strategies.insert(strategy_id.to_string(), StrategyAllocation { strategy_id: strategy_id.to_string(), weight_bps, active });
        Ok(())
    }

    pub fn active_total_bps(&self) -> u32 {
        self.strategies.values().filter(|s| s.active).map(|s| u32::from(s.weight_bps)).sum()
    }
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
    fn caps_combined_active_strategy_weights_at_10000_bps() {
        let mut r = VaultStrategyRouter::default();
        r.set_strategy("aave", 6_000, true).unwrap();
        assert!(r.set_strategy("curve", 5_000, true).is_err());
        r.set_strategy("curve", 4_000, true).unwrap();
        assert_eq!(r.active_total_bps(), 10_000);
    }
}
