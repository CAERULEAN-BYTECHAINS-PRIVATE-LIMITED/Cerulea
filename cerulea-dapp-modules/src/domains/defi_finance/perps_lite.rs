use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "perps-lite",
    title: "Perpetuals (Lite)",
    raw_category: "defi-finance",
    domain: DappDomain::DefiFinance,
    division: None,
    blurb: "Basic perpetual futures with capped risk.",
    depends_on: &["oracles", "treasury"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by perps-lite.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PerpPosition {
    pub is_long: bool,
    pub size: u128,
    pub entry_price: u128,
    pub margin: u128,
    pub max_leverage: u64,
}

impl PerpPosition {
    pub fn unrealized_pnl(&self, mark_price: u128) -> i128 {
        let diff = if self.is_long {
            mark_price as i128 - self.entry_price as i128
        } else {
            self.entry_price as i128 - mark_price as i128
        };
        diff.saturating_mul(self.size as i128)
    }
}

pub fn open_position(
    is_long: bool,
    size: u128,
    entry_price: u128,
    margin: u128,
    max_leverage: u64,
) -> Result<PerpPosition, ModuleError> {
    if size == 0 || entry_price == 0 || margin == 0 || max_leverage == 0 {
        return Err(ModuleError::InvalidInput("size, price, margin, and max_leverage must be positive.".into()));
    }
    let notional = size.saturating_mul(entry_price);
    let max_notional = margin.saturating_mul(max_leverage as u128);
    if notional > max_notional {
        return Err(ModuleError::InvalidInput(format!(
            "position notional {notional} exceeds max allowed {max_notional}."
        )));
    }
    Ok(PerpPosition {
        is_long,
        size,
        entry_price,
        margin,
        max_leverage,
    })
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
    fn caps_lite_perp_leverage_and_computes_short_pnl() {
        let short = open_position(false, 2, 100, 100, 5).unwrap();
        assert_eq!(short.unrealized_pnl(90), 20);
        assert!(open_position(true, 10, 100, 100, 5).is_err());
    }
}
