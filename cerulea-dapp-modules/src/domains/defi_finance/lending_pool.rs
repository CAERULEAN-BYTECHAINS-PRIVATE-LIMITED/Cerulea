use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "lending-pool",
    title: "Lending Pool",
    raw_category: "defi-finance",
    domain: DappDomain::DefiFinance,
    division: Some("dapps"),
    blurb: "Provides Lending Pool records for Lending & Borrowing.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Lending Pool"];

/// Builds the Blueprint fragment contributed by lending-pool.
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

/// Lending liquidity pool tracking deposits, borrows, and utilization bps.
#[derive(Debug, Default)]
pub struct LendingPool {
    pub total_supplied: u128,
    pub total_borrowed: u128,
}

impl LendingPool {
    pub fn supply(&mut self, amount: u128) -> Result<(), ModuleError> {
        require_positive_u128(amount, "amount")?;
        self.total_supplied = self.total_supplied.saturating_add(amount);
        Ok(())
    }

    pub fn borrow(&mut self, amount: u128) -> Result<(), ModuleError> {
        require_positive_u128(amount, "amount")?;
        let available = self.total_supplied.saturating_sub(self.total_borrowed);
        if amount > available {
            return Err(ModuleError::InsufficientBalance { available, required: amount });
        }
        self.total_borrowed += amount;
        Ok(())
    }

    pub fn utilization_bps(&self) -> u16 {
        if self.total_supplied == 0 { return 0; }
        (self.total_borrowed.saturating_mul(10_000) / self.total_supplied) as u16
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
    fn tracks_pool_liquidity_and_utilization() {
        let mut pool = LendingPool::default();
        pool.supply(1_000).unwrap();
        pool.borrow(400).unwrap();
        assert_eq!(pool.utilization_bps(), 4_000);
        assert!(pool.borrow(700).is_err());
    }
}
