use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "price-portfolio",
    title: "Price and Portfolio",
    raw_category: "defi-finance",
    domain: DappDomain::DefiFinance,
    division: None,
    blurb: "Price feeds, holdings, and charts for users.",
    depends_on: &["oracles"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by price-portfolio.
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

/// Portfolio valuation helper computing total value from holdings and live prices.
pub fn value_portfolio(holdings: &BTreeMap<String, u128>, prices: &BTreeMap<String, u128>) -> Result<u128, ModuleError> {
    let mut total: u128 = 0;
    for (asset, &qty) in holdings {
        let &price = prices.get(asset).ok_or_else(|| ModuleError::NotFound(format!("Missing price for '{asset}'.")))?;
        total = total.checked_add(qty.saturating_mul(price)).ok_or_else(|| ModuleError::InvalidInput("Portfolio value overflow.".into()))?;
    }
    Ok(total)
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
    fn values_portfolio_and_fails_on_missing_price() {
        let holdings = BTreeMap::from([("ETH".to_string(), 2), ("USDC".to_string(), 500)]);
        let prices = BTreeMap::from([("ETH".to_string(), 3_000), ("USDC".to_string(), 1)]);
        assert_eq!(value_portfolio(&holdings, &prices).unwrap(), 6_500);
        assert!(value_portfolio(&holdings, &BTreeMap::new()).is_err());
    }
}
