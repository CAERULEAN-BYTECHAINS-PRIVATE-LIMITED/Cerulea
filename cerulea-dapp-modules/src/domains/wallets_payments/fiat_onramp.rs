use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "fiat-onramp",
    title: "Fiat On-Ramp",
    raw_category: "wallets-payments",
    domain: DappDomain::WalletsPayments,
    division: None,
    blurb: "Convert local currency to crypto inside the app.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Fiat Onramp"];

/// Builds the Blueprint fragment contributed by fiat-onramp.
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
pub struct OnRampOrder {
    pub order_id: String,
    pub currency: String,
    pub fiat_amount: u128,
    pub fee: u128,
    pub net_amount: u128,
}

pub fn create_onramp_order(
    order_id: &str,
    currency: &str,
    fiat_amount: u128,
    fee_bps: u16,
) -> Result<OnRampOrder, ModuleError> {
    require_non_empty(order_id, "order_id")?;
    require_non_empty(currency, "currency")?;
    require_positive_u128(fiat_amount, "fiat_amount")?;
    if fee_bps >= 10_000 {
        return Err(ModuleError::InvalidInput("fee_bps must be < 10000".into()));
    }
    let fee = fiat_amount.saturating_mul(u128::from(fee_bps)) / 10_000;
    Ok(OnRampOrder {
        order_id: order_id.to_string(),
        currency: currency.to_uppercase(),
        fiat_amount,
        fee,
        net_amount: fiat_amount - fee,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::WalletsPayments);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn creates_onramp_order_with_fee() {
        let order = create_onramp_order("ord_1", "inr", 10_000, 100).unwrap();
        assert_eq!((order.fee, order.net_amount), (100, 9_900));
    }
}
