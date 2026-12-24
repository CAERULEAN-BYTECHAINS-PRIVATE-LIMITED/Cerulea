use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "liquid-staking",
    title: "Liquid Staking",
    raw_category: "defi-finance",
    domain: DappDomain::DefiFinance,
    division: None,
    blurb: "Stake assets and receive transferable receipt tokens.",
    depends_on: &["erc20", "oracles"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by liquid-staking.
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

/// Liquid staking pool minting transferable receipt tokens appreciating with rewards.
#[derive(Debug, Default)]
pub struct LiquidStakingPool {
    pub total_staked: u128,
    pub total_receipts: u128,
    receipts: BTreeMap<String, u128>,
}

impl LiquidStakingPool {
    pub fn stake(&mut self, account: &str, amount: u128) -> Result<u128, ModuleError> {
        require_positive_u128(amount, "amount")?;
        let minted = if self.total_receipts == 0 || self.total_staked == 0 {
            amount
        } else {
            amount.saturating_mul(self.total_receipts) / self.total_staked
        };
        self.total_staked += amount;
        self.total_receipts += minted;
        *self.receipts.entry(account.to_string()).or_insert(0) += minted;
        Ok(minted)
    }

    pub fn add_rewards(&mut self, rewards: u128) -> Result<(), ModuleError> {
        require_positive_u128(rewards, "rewards")?;
        self.total_staked = self.total_staked.saturating_add(rewards);
        Ok(())
    }

    pub fn unstake(&mut self, account: &str, receipt_amount: u128) -> Result<u128, ModuleError> {
        require_positive_u128(receipt_amount, "receipt_amount")?;
        let held = self.receipts.get(account).copied().unwrap_or(0);
        if held < receipt_amount || self.total_receipts == 0 {
            return Err(ModuleError::InsufficientBalance { available: held, required: receipt_amount });
        }
        let underlying = receipt_amount.saturating_mul(self.total_staked) / self.total_receipts;
        self.receipts.insert(account.to_string(), held - receipt_amount);
        self.total_receipts -= receipt_amount;
        self.total_staked -= underlying;
        Ok(underlying)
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
    fn accrues_staking_rewards_into_receipt_rate() {
        let mut pool = LiquidStakingPool::default();
        assert_eq!(pool.stake("alice", 100).unwrap(), 100);
        pool.add_rewards(50).unwrap();
        assert_eq!(pool.unstake("alice", 100).unwrap(), 150);
    }
}
