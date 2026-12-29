use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "fees",
    title: "Transaction Fee Model",
    raw_category: "economics-staking",
    domain: "economics_staking",
    division: None,
    blurb: "Base gas, burn share, and priority fees.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Fees"];
pub const ACTIONS: &[&str] = &["base_fee_per_gas", "charge_tx", "on_block_close", "total_burned", "total_treasury"];

pub const FEE_BREAKDOWN_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "gas_used", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "base_fee_total", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "burned", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "treasury_share", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "proposer_tip", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "total_charged", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FeeBreakdown {
    pub gas_used: u64,
    pub base_fee_total: u128,
    pub burned: u128,
    pub treasury_share: u128,
    pub proposer_tip: u128,
    pub total_charged: u128,
}

/// Dynamic EIP-1559-style fee engine tracking base fee adjustments against target gas,
/// burn share bps, treasury share bps, and priority fee tips.
pub struct FeeModelEngine {
    base_fee_per_gas: u128,
    min_base_fee: u128,
    target_gas_per_block: u64,
    max_adjust_denom: u128,
    burn_share_bps: u16,
    treasury_share_bps: u16,
    total_burned: u128,
    total_treasury: u128,
}

impl FeeModelEngine {
    pub fn new(
        initial_base_fee: u128,
        min_base_fee: u128,
        target_gas_per_block: u64,
        max_adjust_denom: u128,
        burn_share_bps: u16,
        treasury_share_bps: u16,
    ) -> Result<Self, EnterpriseError> {
        if target_gas_per_block == 0 || max_adjust_denom == 0 {
            return Err(EnterpriseError::InvalidInput("target gas and adjust denom must be positive".into()));
        }
        if initial_base_fee < min_base_fee {
            return Err(EnterpriseError::InvalidInput("initial base fee below floor".into()));
        }
        if burn_share_bps.saturating_add(treasury_share_bps) > 10_000 {
            return Err(EnterpriseError::InvalidInput("burn + treasury bps cannot exceed 10000".into()));
        }
        Ok(Self {
            base_fee_per_gas: initial_base_fee,
            min_base_fee,
            target_gas_per_block,
            max_adjust_denom,
            burn_share_bps,
            treasury_share_bps,
            total_burned: 0,
            total_treasury: 0,
        })
    }

    pub fn base_fee_per_gas(&self) -> u128 {
        self.base_fee_per_gas
    }

    pub fn charge_tx(&mut self, gas_used: u64, priority_fee_per_gas: u128) -> Result<FeeBreakdown, EnterpriseError> {
        if gas_used == 0 {
            return Err(EnterpriseError::InvalidInput("gas_used must be positive".into()));
        }
        let base_fee_total = self
            .base_fee_per_gas
            .checked_mul(gas_used as u128)
            .ok_or_else(|| EnterpriseError::Overflow("base fee overflow".into()))?;
        let burned = base_fee_total.saturating_mul(self.burn_share_bps as u128) / 10_000;
        let treasury_share = base_fee_total.saturating_mul(self.treasury_share_bps as u128) / 10_000;
        let remainder_to_proposer = base_fee_total
            .saturating_sub(burned)
            .saturating_sub(treasury_share);
        let tip = priority_fee_per_gas
            .checked_mul(gas_used as u128)
            .ok_or_else(|| EnterpriseError::Overflow("priority tip overflow".into()))?;
        let proposer_tip = tip.saturating_add(remainder_to_proposer);
        let total_charged = base_fee_total.saturating_add(tip);

        self.total_burned = self.total_burned.saturating_add(burned);
        self.total_treasury = self.total_treasury.saturating_add(treasury_share);
        Ok(FeeBreakdown {
            gas_used,
            base_fee_total,
            burned,
            treasury_share,
            proposer_tip,
            total_charged,
        })
    }

    /// Updates base fee after a block closes based on gas utilization vs target.
    pub fn on_block_close(&mut self, block_gas_used: u64) -> u128 {
        let target = self.target_gas_per_block as u128;
        let used = block_gas_used as u128;
        if used > target {
            let delta = self
                .base_fee_per_gas
                .saturating_mul(used - target)
                / target
                / self.max_adjust_denom;
            self.base_fee_per_gas = self.base_fee_per_gas.saturating_add(delta.max(1));
        } else if used < target {
            let delta = self
                .base_fee_per_gas
                .saturating_mul(target - used)
                / target
                / self.max_adjust_denom;
            self.base_fee_per_gas = self
                .base_fee_per_gas
                .saturating_sub(delta)
                .max(self.min_base_fee);
        }
        self.base_fee_per_gas
    }

    pub fn total_burned(&self) -> u128 {
        self.total_burned
    }

    pub fn total_treasury(&self) -> u128 {
        self.total_treasury
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn splits_fees_and_adjusts_base_fee_dynamically() {
        let mut fees = FeeModelEngine::new(100, 10, 1_000_000, 8, 7_000, 2_000).unwrap();
        let bd = fees.charge_tx(10_000, 5).unwrap();
        assert_eq!(bd.base_fee_total, 1_000_000);
        assert_eq!(bd.burned, 700_000);
        assert_eq!(bd.treasury_share, 200_000);
        assert_eq!(bd.proposer_tip, 150_000); // 100k base remainder + 50k priority tip
        assert_eq!(bd.total_charged, 1_050_000);

        let higher = fees.on_block_close(2_000_000);
        assert!(higher > 100);
        let lower = fees.on_block_close(0);
        assert!(lower < higher);
    }
}
