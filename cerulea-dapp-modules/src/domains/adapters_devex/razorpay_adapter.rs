use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "razorpay-adapter",
    title: "Razorpay Adapter",
    raw_category: "integrations",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "UPI and cards in India via Razorpay.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by razorpay-adapter.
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RazorpayOrder {
    pub order_id: String,
    pub amount_paise: u128,
    pub receipt: String,
    pub captured: bool,
    pub refunded_paise: u128,
}

/// Razorpay order/capture/refund state machine with INR paise validation.
#[derive(Debug, Default)]
pub struct RazorpayAdapterEngine {
    orders: BTreeMap<String, RazorpayOrder>,
}

impl RazorpayAdapterEngine {
    pub fn create_order(&mut self, order_id: &str, amount_paise: u128, receipt: &str) -> Result<(), ModuleError> {
        require_non_empty(order_id, "order_id")?;
        require_non_empty(receipt, "receipt")?;
        require_positive_u128(amount_paise, "amount_paise")?;
        if self.orders.contains_key(order_id) { return Err(ModuleError::AlreadyExists("Order already exists.".into())); }
        self.orders.insert(order_id.to_string(), RazorpayOrder { order_id: order_id.to_string(), amount_paise, receipt: receipt.to_string(), captured: false, refunded_paise: 0 });
        Ok(())
    }

    pub fn capture(&mut self, order_id: &str) -> Result<(), ModuleError> {
        let ord = self.orders.get_mut(order_id).ok_or_else(|| ModuleError::NotFound("Order not found.".into()))?;
        if ord.captured { return Err(ModuleError::AlreadyExists("Order already captured.".into())); }
        ord.captured = true;
        Ok(())
    }

    pub fn refund(&mut self, order_id: &str, amount_paise: u128) -> Result<u128, ModuleError> {
        require_positive_u128(amount_paise, "amount_paise")?;
        let ord = self.orders.get_mut(order_id).ok_or_else(|| ModuleError::NotFound("Order not found.".into()))?;
        if !ord.captured { return Err(ModuleError::InvalidInput("Cannot refund uncaptured order.".into())); }
        let remaining = ord.amount_paise.saturating_sub(ord.refunded_paise);
        if amount_paise > remaining {
            return Err(ModuleError::InsufficientBalance { available: remaining, required: amount_paise });
        }
        ord.refunded_paise += amount_paise;
        Ok(ord.refunded_paise)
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
    fn creates_captures_and_partially_refunds_order() {
        let mut rzp = RazorpayAdapterEngine::default();
        rzp.create_order("ord_1", 50_000, "rcpt_1").unwrap();
        assert!(rzp.refund("ord_1", 10_000).is_err());
        rzp.capture("ord_1").unwrap();
        assert_eq!(rzp.refund("ord_1", 20_000).unwrap(), 20_000);
        assert!(rzp.refund("ord_1", 40_000).is_err());
    }
}
