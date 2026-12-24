use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "lending-borrowing",
    title: "Lending and Borrowing",
    raw_category: "defi-finance",
    domain: DappDomain::DefiFinance,
    division: None,
    blurb: "Over-collateralized loans with interest.",
    depends_on: &["erc20", "oracles"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by lending-borrowing.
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

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Position { pub collateral: u128, pub debt: u128 }

/// Over-collateralized lending engine enforcing LTV ratio & liquidation eligibility.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LendingEngine {
    max_ltv_bps: u16,
    positions: BTreeMap<String, Position>,
}

impl LendingEngine {
    pub fn new(max_ltv_bps: u16) -> Result<Self, ModuleError> {
        if max_ltv_bps == 0 || max_ltv_bps > 9_500 {
            return Err(ModuleError::InvalidInput("max_ltv_bps must be 1..=9500.".into()));
        }
        Ok(Self { max_ltv_bps, positions: BTreeMap::new() })
    }

    pub fn deposit_collateral(&mut self, acct: &str, amount: u128) -> Result<(), ModuleError> {
        require_positive_u128(amount, "amount")?;
        self.positions.entry(acct.to_string()).or_default().collateral += amount;
        Ok(())
    }

    pub fn borrow(&mut self, acct: &str, amount: u128, collateral_price: u128) -> Result<(), ModuleError> {
        require_positive_u128(amount, "amount")?;
        require_positive_u128(collateral_price, "collateral_price")?;
        let pos = self.positions.get_mut(acct).ok_or_else(|| ModuleError::NotFound("No collateral position.".into()))?;
        let max_borrow = pos.collateral.saturating_mul(collateral_price).saturating_mul(u128::from(self.max_ltv_bps)) / 10_000;
        let next_debt = pos.debt.saturating_add(amount);
        if next_debt > max_borrow {
            return Err(ModuleError::LimitExceeded { current: next_debt, limit: max_borrow });
        }
        pos.debt = next_debt;
        Ok(())
    }

    pub fn repay(&mut self, acct: &str, amount: u128) -> Result<u128, ModuleError> {
        require_positive_u128(amount, "amount")?;
        let pos = self.positions.get_mut(acct).ok_or_else(|| ModuleError::NotFound("Position not found.".into()))?;
        pos.debt = pos.debt.saturating_sub(amount);
        Ok(pos.debt)
    }

    pub fn is_liquidatable(&self, acct: &str, collateral_price: u128) -> bool {
        let Some(pos) = self.positions.get(acct) else { return false };
        let max_borrow = pos.collateral.saturating_mul(collateral_price).saturating_mul(u128::from(self.max_ltv_bps)) / 10_000;
        pos.debt > max_borrow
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
    fn enforces_ltv_repayment_and_liquidation_check() {
        let mut lend = LendingEngine::new(7_500).unwrap();
        lend.deposit_collateral("alice", 100).unwrap();
        assert!(lend.borrow("alice", 800, 10).is_err());
        lend.borrow("alice", 700, 10).unwrap();
        assert!(!lend.is_liquidatable("alice", 10));
        assert!(lend.is_liquidatable("alice", 8));
        assert_eq!(lend.repay("alice", 200).unwrap(), 500);
        assert!(!lend.is_liquidatable("alice", 8));
    }
}
