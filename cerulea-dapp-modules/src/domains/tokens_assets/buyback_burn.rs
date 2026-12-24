use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "buyback-burn",
    title: "Buyback and Burn",
    raw_category: "tokens-assets",
    domain: DappDomain::TokensAssets,
    division: None,
    blurb: "Automated buybacks and token burns.",
    depends_on: &["treasury", "erc20"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BuybackExecution {
    pub seq: u64,
    pub executed_by: String,
    pub spend_amount: u128,
    pub tokens_burned: u128,
    pub timestamp: u64,
}

/// Production-grade Buyback & Burn controller with budget treasury, cooldown
/// interval, per-execution cap, minimum slippage-protected burn floor,
/// pause control, and full execution history.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BuybackBurnController {
    owner: String,
    budget: u128,
    total_spent: u128,
    total_burned: u128,
    max_per_execution: u128,
    cooldown_seconds: u64,
    last_execution_at: Option<u64>,
    paused: bool,
    history: Vec<BuybackExecution>,
}

impl BuybackBurnController {
    pub fn new(owner: &str, max_per_execution: u128, cooldown_seconds: u64) -> Result<Self, ModuleError> {
        require_non_empty(owner, "owner")?;
        require_positive_u128(max_per_execution, "max_per_execution")?;
        Ok(Self {
            owner: owner.to_string(),
            budget: 0,
            total_spent: 0,
            total_burned: 0,
            max_per_execution,
            cooldown_seconds,
            last_execution_at: None,
            paused: false,
            history: Vec::new(),
        })
    }

    pub fn budget(&self) -> u128 { self.budget }
    pub fn total_spent(&self) -> u128 { self.total_spent }
    pub fn total_burned(&self) -> u128 { self.total_burned }
    pub fn history(&self) -> &[BuybackExecution] { &self.history }

    pub fn fund(&mut self, amount: u128) -> Result<u128, ModuleError> {
        require_positive_u128(amount, "amount")?;
        self.budget = self.budget.checked_add(amount).ok_or_else(|| ModuleError::InvalidInput("Budget overflow.".into()))?;
        Ok(self.budget)
    }

    pub fn pause(&mut self, caller: &str) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        self.paused = true;
        Ok(())
    }

    pub fn unpause(&mut self, caller: &str) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        self.paused = false;
        Ok(())
    }

    pub fn execute(
        &mut self,
        caller: &str,
        spend_amount: u128,
        tokens_out: u128,
        min_tokens_out: u128,
        now: u64,
    ) -> Result<u64, ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        if self.paused { return Err(ModuleError::Unauthorized("Buyback controller is paused.".into())); }
        require_positive_u128(spend_amount, "spend_amount")?;
        require_positive_u128(tokens_out, "tokens_out")?;
        if spend_amount > self.max_per_execution {
            return Err(ModuleError::LimitExceeded { current: spend_amount, limit: self.max_per_execution });
        }
        if let Some(last) = self.last_execution_at {
            if now < last.saturating_add(self.cooldown_seconds) {
                return Err(ModuleError::InvalidInput("Buyback cooldown window still active.".into()));
            }
        }
        if tokens_out < min_tokens_out {
            return Err(ModuleError::InvalidInput("Output below min_tokens_out slippage floor.".into()));
        }
        if self.budget < spend_amount {
            return Err(ModuleError::InsufficientBalance { available: self.budget, required: spend_amount });
        }
        self.budget -= spend_amount;
        self.total_spent = self.total_spent.saturating_add(spend_amount);
        self.total_burned = self.total_burned.saturating_add(tokens_out);
        self.last_execution_at = Some(now);
        let seq = (self.history.len() as u64) + 1;
        self.history.push(BuybackExecution {
            seq,
            executed_by: caller.to_string(),
            spend_amount,
            tokens_burned: tokens_out,
            timestamp: now,
        });
        Ok(seq)
    }
}

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec!["fund".into(), "execute".into(), "pause".into(), "unpause".into()],
        params,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.action_names.len(), 4);
    }

    #[test]
    fn enforces_cap_cooldown_slippage_and_budget() {
        let mut ctrl = BuybackBurnController::new("owner", 200, 60).unwrap();
        ctrl.fund(350).unwrap();
        assert!(ctrl.execute("owner", 250, 100, 90, 10).is_err());
        assert!(ctrl.execute("owner", 100, 80, 90, 10).is_err());
        assert_eq!(ctrl.execute("owner", 150, 120, 100, 10).unwrap(), 1);
        assert!(ctrl.execute("owner", 100, 80, 50, 40).is_err());
        assert_eq!(ctrl.execute("owner", 100, 80, 50, 70).unwrap(), 2);
        assert_eq!(ctrl.budget(), 100);
        assert_eq!(ctrl.total_burned(), 200);
        assert_eq!(ctrl.history().len(), 2);
    }
}
