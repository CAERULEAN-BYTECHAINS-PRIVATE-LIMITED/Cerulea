use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "token-sale-launchpad",
    title: "Token Sale Launchpad",
    raw_category: "defi-finance",
    domain: DappDomain::DefiFinance,
    division: Some("dapps"),
    blurb: "Provides Token Sale Launchpad records for Crowdfunding / Launchpad.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Token Sale Launchpad"];

/// Builds the Blueprint fragment contributed by token-sale-launchpad.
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

/// Token sale launchpad enforcing hard cap, per-wallet allocation cap, and sale window.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TokenSaleEngine {
    pub hard_cap: u128,
    pub per_wallet_cap: u128,
    pub starts_at: u64,
    pub ends_at: u64,
    pub raised: u128,
    contributions: BTreeMap<String, u128>,
}

impl TokenSaleEngine {
    pub fn new(hard_cap: u128, per_wallet_cap: u128, starts_at: u64, ends_at: u64) -> Result<Self, ModuleError> {
        if hard_cap == 0 || per_wallet_cap == 0 || ends_at <= starts_at {
            return Err(ModuleError::InvalidInput("Invalid launchpad parameters.".into()));
        }
        Ok(Self { hard_cap, per_wallet_cap, starts_at, ends_at, raised: 0, contributions: BTreeMap::new() })
    }

    pub fn contribute(&mut self, buyer: &str, amount: u128, now: u64) -> Result<(), ModuleError> {
        require_positive_u128(amount, "amount")?;
        if now < self.starts_at || now > self.ends_at {
            return Err(ModuleError::Expired("Outside token sale window.".into()));
        }
        let prev = self.contributions.get(buyer).copied().unwrap_or(0);
        if prev.saturating_add(amount) > self.per_wallet_cap {
            return Err(ModuleError::LimitExceeded { current: prev + amount, limit: self.per_wallet_cap });
        }
        if self.raised.saturating_add(amount) > self.hard_cap {
            return Err(ModuleError::LimitExceeded { current: self.raised + amount, limit: self.hard_cap });
        }
        self.contributions.insert(buyer.to_string(), prev + amount);
        self.raised += amount;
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
        assert_eq!(frag.domain, DappDomain::DefiFinance);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn enforces_sale_window_wallet_cap_and_hard_cap() {
        let mut sale = TokenSaleEngine::new(100, 60, 10, 100).unwrap();
        assert!(sale.contribute("alice", 10, 5).is_err());
        sale.contribute("alice", 50, 50).unwrap();
        assert!(sale.contribute("alice", 20, 50).is_err());
        assert!(sale.contribute("bob", 60, 50).is_err());
        sale.contribute("bob", 50, 50).unwrap();
        assert_eq!(sale.raised, 100);
    }
}
