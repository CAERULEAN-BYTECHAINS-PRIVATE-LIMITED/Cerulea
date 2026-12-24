use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "prediction-market",
    title: "Prediction Market",
    raw_category: "defi-finance",
    domain: DappDomain::DefiFinance,
    division: Some("dapps"),
    blurb: "Provides Prediction Market records for Prediction Markets.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Prediction Market"];

/// Builds the Blueprint fragment contributed by prediction-market.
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

/// Binary prediction market with pari-mutuel payout resolution.
#[derive(Debug, Default)]
pub struct BinaryPredictionMarket {
    pub yes_pool: u128,
    pub no_pool: u128,
    pub resolved: Option<bool>,
    yes_bets: BTreeMap<String, u128>,
    no_bets: BTreeMap<String, u128>,
}

impl BinaryPredictionMarket {
    pub fn bet(&mut self, account: &str, on_yes: bool, amount: u128) -> Result<(), ModuleError> {
        if self.resolved.is_some() { return Err(ModuleError::InvalidInput("Market already resolved.".into())); }
        require_positive_u128(amount, "amount")?;
        if on_yes {
            self.yes_pool += amount;
            *self.yes_bets.entry(account.to_string()).or_insert(0) += amount;
        } else {
            self.no_pool += amount;
            *self.no_bets.entry(account.to_string()).or_insert(0) += amount;
        }
        Ok(())
    }

    pub fn resolve(&mut self, outcome_yes: bool) -> Result<(), ModuleError> {
        if self.resolved.is_some() { return Err(ModuleError::AlreadyExists("Already resolved.".into())); }
        self.resolved = Some(outcome_yes);
        Ok(())
    }

    pub fn payout_of(&self, account: &str) -> Result<u128, ModuleError> {
        let Some(outcome) = self.resolved else { return Err(ModuleError::InvalidInput("Market not resolved yet.".into())); };
        let total_pool = self.yes_pool.saturating_add(self.no_pool);
        let (stake, win_pool) = if outcome {
            (self.yes_bets.get(account).copied().unwrap_or(0), self.yes_pool)
        } else {
            (self.no_bets.get(account).copied().unwrap_or(0), self.no_pool)
        };
        if stake == 0 || win_pool == 0 { return Ok(0); }
        Ok(stake.saturating_mul(total_pool) / win_pool)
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
    fn settles_pari_mutuel_prediction_market() {
        let mut m = BinaryPredictionMarket::default();
        m.bet("alice", true, 100).unwrap();
        m.bet("bob", false, 300).unwrap();
        m.resolve(true).unwrap();
        assert_eq!(m.payout_of("alice").unwrap(), 400);
        assert_eq!(m.payout_of("bob").unwrap(), 0);
    }
}
