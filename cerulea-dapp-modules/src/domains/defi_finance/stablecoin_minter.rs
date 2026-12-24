use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "stablecoin-minter",
    title: "Stablecoin Minter",
    raw_category: "defi-finance",
    domain: DappDomain::DefiFinance,
    division: Some("dapps"),
    blurb: "Provides Stablecoin Minter records for Stablecoin Issuer.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Stablecoin Minter"];

/// Builds the Blueprint fragment contributed by stablecoin-minter.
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
use crate::validator::require_positive_u128;

/// Reserve-backed stablecoin minter enforcing 100%+ collateralization ratio.
#[derive(Debug, Default)]
pub struct StablecoinMinter {
    pub reserve_value: u128,
    pub minted_supply: u128,
    min_ratio_bps: u16,
}

impl StablecoinMinter {
    pub fn new(min_ratio_bps: u16) -> Result<Self, ModuleError> {
        if min_ratio_bps < 10_000 {
            return Err(ModuleError::InvalidInput("min_ratio_bps must be >= 10000 (100%).".into()));
        }
        Ok(Self { reserve_value: 0, minted_supply: 0, min_ratio_bps })
    }

    pub fn deposit_reserve(&mut self, value: u128) -> Result<(), ModuleError> {
        require_positive_u128(value, "value")?;
        self.reserve_value = self.reserve_value.saturating_add(value);
        Ok(())
    }

    pub fn mint(&mut self, amount: u128) -> Result<(), ModuleError> {
        require_positive_u128(amount, "amount")?;
        let next_supply = self.minted_supply.saturating_add(amount);
        let required_reserve = next_supply.saturating_mul(u128::from(self.min_ratio_bps)) / 10_000;
        if self.reserve_value < required_reserve {
            return Err(ModuleError::InsufficientBalance { available: self.reserve_value, required: required_reserve });
        }
        self.minted_supply = next_supply;
        Ok(())
    }

    pub fn redeem(&mut self, amount: u128) -> Result<(), ModuleError> {
        if self.minted_supply < amount || self.reserve_value < amount {
            return Err(ModuleError::InsufficientBalance { available: self.minted_supply, required: amount });
        }
        self.minted_supply -= amount;
        self.reserve_value -= amount;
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
        assert_eq!(frag.domain, DappDomain::DefiFinance);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn enforces_reserve_backing_on_mint_and_redeem() {
        let mut sm = StablecoinMinter::new(10_000).unwrap();
        sm.deposit_reserve(1_000).unwrap();
        sm.mint(1_000).unwrap();
        assert!(sm.mint(1).is_err());
        sm.redeem(400).unwrap();
        assert_eq!((sm.reserve_value, sm.minted_supply), (600, 600));
    }
}
