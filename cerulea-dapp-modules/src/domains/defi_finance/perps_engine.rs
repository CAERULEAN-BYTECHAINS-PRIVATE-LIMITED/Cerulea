use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "perps-engine",
    title: "Perps Engine",
    raw_category: "defi-finance",
    domain: DappDomain::DefiFinance,
    division: Some("dapps"),
    blurb: "Provides Perps Engine records for Derivatives Exchange.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Perps Engine"];

/// Builds the Blueprint fragment contributed by perps-engine.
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PerpPosition {
    pub is_long: bool,
    pub size: u128,
    pub entry_price: u128,
    pub margin: u128,
}

impl PerpPosition {
    pub fn unrealized_pnl(&self, mark_price: u128) -> i128 {
        let diff = (mark_price as i128) - (self.entry_price as i128);
        let signed = if self.is_long { diff } else { -diff };
        signed.saturating_mul(self.size as i128)
    }

    pub fn equity(&self, mark_price: u128) -> i128 {
        (self.margin as i128).saturating_add(self.unrealized_pnl(mark_price))
    }

    pub fn is_liquidatable(&self, mark_price: u128, maintenance_bps: u16) -> bool {
        let notional = self.size.saturating_mul(mark_price);
        let min_margin = (notional.saturating_mul(u128::from(maintenance_bps)) / 10_000) as i128;
        self.equity(mark_price) < min_margin
    }
}

pub fn open_position(is_long: bool, size: u128, entry_price: u128, margin: u128, max_leverage: u128) -> Result<PerpPosition, ModuleError> {
    if size == 0 || entry_price == 0 || margin == 0 {
        return Err(ModuleError::InvalidInput("size, entry_price, and margin must be > 0.".into()));
    }
    let notional = size.saturating_mul(entry_price);
    if notional > margin.saturating_mul(max_leverage) {
        return Err(ModuleError::LimitExceeded { current: notional, limit: margin.saturating_mul(max_leverage) });
    }
    Ok(PerpPosition { is_long, size, entry_price, margin })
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
    fn enforces_max_leverage_pnl_and_liquidation() {
        assert!(open_position(true, 20, 100, 100, 10).is_err());
        let pos = open_position(true, 5, 100, 100, 10).unwrap();
        assert_eq!(pos.unrealized_pnl(110), 50);
        assert!(!pos.is_liquidatable(100, 500));
        assert!(pos.is_liquidatable(80, 500));
    }
}
