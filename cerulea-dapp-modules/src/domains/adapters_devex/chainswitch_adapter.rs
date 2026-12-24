use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "chainswitch-adapter",
    title: "CoinSwitch Adapter",
    raw_category: "integrations",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "On-ramp option for India via CoinSwitch.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by chainswitch-adapter.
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

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RampOrderStatus {
    Created,
    Completed,
    Cancelled,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CoinSwitchOrder {
    pub order_id: String,
    pub asset: String,
    pub inr_amount: u128,
    pub status: RampOrderStatus,
}

/// CoinSwitch India on-ramp order adapter with INR bounds and idempotent status checks.
#[derive(Debug, Default)]
pub struct CoinSwitchAdapterEngine {
    min_inr: u128,
    max_inr: u128,
    orders: BTreeMap<String, CoinSwitchOrder>,
}

impl CoinSwitchAdapterEngine {
    pub fn new(min_inr: u128, max_inr: u128) -> Result<Self, ModuleError> {
        if min_inr == 0 || max_inr < min_inr {
            return Err(ModuleError::InvalidInput("Invalid INR order bounds.".into()));
        }
        Ok(Self { min_inr, max_inr, orders: BTreeMap::new() })
    }

    pub fn create_order(&mut self, order_id: &str, asset: &str, inr_amount: u128) -> Result<(), ModuleError> {
        require_non_empty(order_id, "order_id")?;
        require_non_empty(asset, "asset")?;
        require_positive_u128(inr_amount, "inr_amount")?;
        if inr_amount < self.min_inr || inr_amount > self.max_inr {
            return Err(ModuleError::LimitExceeded { current: inr_amount, limit: self.max_inr });
        }
        if self.orders.contains_key(order_id) {
            return Err(ModuleError::AlreadyExists("Order already exists.".into()));
        }
        self.orders.insert(order_id.to_string(), CoinSwitchOrder { order_id: order_id.to_string(), asset: asset.to_uppercase(), inr_amount, status: RampOrderStatus::Created });
        Ok(())
    }

    pub fn complete(&mut self, order_id: &str) -> Result<(), ModuleError> {
        let ord = self.orders.get_mut(order_id).ok_or_else(|| ModuleError::NotFound("Order not found.".into()))?;
        if ord.status != RampOrderStatus::Created { return Err(ModuleError::InvalidInput("Order not open.".into())); }
        ord.status = RampOrderStatus::Completed;
        Ok(())
    }

    pub fn cancel(&mut self, order_id: &str) -> Result<(), ModuleError> {
        let ord = self.orders.get_mut(order_id).ok_or_else(|| ModuleError::NotFound("Order not found.".into()))?;
        if ord.status != RampOrderStatus::Created { return Err(ModuleError::InvalidInput("Order not open.".into())); }
        ord.status = RampOrderStatus::Cancelled;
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
        assert_eq!(frag.domain, DappDomain::AdaptersDevex);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn validates_inr_bounds_and_lifecycle() {
        let mut eng = CoinSwitchAdapterEngine::new(100, 100_000).unwrap();
        assert!(eng.create_order("o1", "usdc", 50).is_err());
        eng.create_order("o1", "usdc", 5_000).unwrap();
        eng.complete("o1").unwrap();
        assert!(eng.cancel("o1").is_err());
    }
}
