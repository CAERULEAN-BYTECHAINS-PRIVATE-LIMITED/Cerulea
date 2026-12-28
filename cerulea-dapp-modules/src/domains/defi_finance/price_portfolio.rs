use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};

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
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub const ACTIONS: &[&str] = &[
    "record_price",
    "set_holding",
    "snapshot_portfolio",
    "get_valuation",
    "get_history",
];

/// Builds the Blueprint fragment contributed by price-portfolio.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

/// Portfolio valuation helper computing total value from holdings and live prices.
pub fn value_portfolio(holdings: &BTreeMap<String, u128>, prices: &BTreeMap<String, u128>) -> Result<u128, ModuleError> {
    let mut total: u128 = 0;
    for (asset, &qty) in holdings {
        let &price = prices
            .get(asset)
            .ok_or_else(|| ModuleError::NotFound(format!("Missing price for '{asset}'.")))?;
        let line = qty
            .checked_mul(price)
            .ok_or_else(|| ModuleError::InvalidInput("Portfolio line value overflow.".into()))?;
        total = total
            .checked_add(line)
            .ok_or_else(|| ModuleError::InvalidInput("Portfolio value overflow.".into()))?;
    }
    Ok(total)
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PricePoint {
    pub asset: String,
    pub quote: String,
    pub price: u128,
    pub updated_at: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PortfolioSnapshot {
    pub owner_id: String,
    pub quote: String,
    pub total_value: u128,
    pub holdings: BTreeMap<String, u128>,
    pub captured_at: u64,
}

/// Stateful price feed and user portfolio valuation engine with snapshot history.
#[derive(Debug, Default)]
pub struct PricePortfolioEngine {
    prices: BTreeMap<String, PricePoint>,
    holdings: BTreeMap<String, BTreeMap<String, u128>>,
    history: BTreeMap<String, Vec<PortfolioSnapshot>>,
}

impl PricePortfolioEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn record_price(
        &mut self,
        asset: &str,
        quote: &str,
        price: u128,
        now: u64,
    ) -> Result<PricePoint, ModuleError> {
        let asset = asset.trim().to_ascii_uppercase();
        let quote = quote.trim().to_ascii_uppercase();
        if asset.is_empty() || quote.is_empty() || price == 0 {
            return Err(ModuleError::InvalidInput("Asset, quote, and positive price are required.".into()));
        }
        let point = PricePoint {
            asset: asset.clone(),
            quote,
            price,
            updated_at: now,
        };
        self.prices.insert(asset, point.clone());
        Ok(point)
    }

    pub fn set_holding(
        &mut self,
        owner_id: &str,
        asset: &str,
        quantity: u128,
    ) -> Result<(), ModuleError> {
        let owner = owner_id.trim();
        let asset = asset.trim().to_ascii_uppercase();
        if owner.is_empty() || asset.is_empty() {
            return Err(ModuleError::InvalidInput("Owner id and asset symbol are required.".into()));
        }
        let bag = self.holdings.entry(owner.to_string()).or_default();
        if quantity == 0 {
            bag.remove(&asset);
        } else {
            bag.insert(asset, quantity);
        }
        Ok(())
    }

    pub fn get_valuation(&self, owner_id: &str) -> Result<u128, ModuleError> {
        let Some(bag) = self.holdings.get(owner_id) else {
            return Ok(0);
        };
        let price_map: BTreeMap<String, u128> = self
            .prices
            .iter()
            .map(|(asset, point)| (asset.clone(), point.price))
            .collect();
        value_portfolio(bag, &price_map)
    }

    pub fn snapshot_portfolio(
        &mut self,
        owner_id: &str,
        quote: &str,
        now: u64,
    ) -> Result<PortfolioSnapshot, ModuleError> {
        let total_value = self.get_valuation(owner_id)?;
        let holdings = self.holdings.get(owner_id).cloned().unwrap_or_default();
        let snap = PortfolioSnapshot {
            owner_id: owner_id.to_string(),
            quote: quote.trim().to_ascii_uppercase(),
            total_value,
            holdings,
            captured_at: now,
        };
        self.history.entry(owner_id.to_string()).or_default().push(snap.clone());
        Ok(snap)
    }

    pub fn get_history(&self, owner_id: &str) -> &[PortfolioSnapshot] {
        self.history.get(owner_id).map(Vec::as_slice).unwrap_or(&[])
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
        assert!(!frag.action_names.is_empty());
    }

    #[test]
    fn values_portfolio_and_fails_on_missing_price() {
        let holdings = BTreeMap::from([("ETH".to_string(), 2), ("USDC".to_string(), 500)]);
        let prices = BTreeMap::from([("ETH".to_string(), 3_000), ("USDC".to_string(), 1)]);
        assert_eq!(value_portfolio(&holdings, &prices).unwrap(), 6_500);
        assert!(value_portfolio(&holdings, &BTreeMap::new()).is_err());
    }

    #[test]
    fn engine_tracks_prices_holdings_and_snapshots() {
        let mut engine = PricePortfolioEngine::new();
        engine.record_price("eth", "usd", 3_000, 10).unwrap();
        engine.record_price("usdc", "usd", 1, 10).unwrap();
        engine.set_holding("alice", "eth", 2).unwrap();
        engine.set_holding("alice", "usdc", 500).unwrap();
        let snap1 = engine.snapshot_portfolio("alice", "usd", 11).unwrap();
        assert_eq!(snap1.total_value, 6_500);
        engine.record_price("eth", "usd", 3_500, 20).unwrap();
        let snap2 = engine.snapshot_portfolio("alice", "usd", 21).unwrap();
        assert_eq!(snap2.total_value, 7_500);
        assert_eq!(engine.get_history("alice").len(), 2);
        engine.set_holding("alice", "usdc", 0).unwrap();
        assert_eq!(engine.get_valuation("alice").unwrap(), 7_000);
    }
}
