use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "paymaster",
    title: "Paymaster",
    raw_category: "identity-access",
    domain: DappDomain::IdentityAccess,
    division: Some("dapps"),
    blurb: "Provides PaymasterTx records for Crypto Wallet.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["PaymasterTx"];

/// Builds the Blueprint fragment contributed by paymaster.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use std::collections::BTreeSet;

use crate::types::ModuleError;
use crate::validator::{require_non_empty, require_positive_u128};

#[derive(Debug, Default)]
pub struct PaymasterPool {
    pub balance: u128,
    allowed_targets: BTreeSet<String>,
}

impl PaymasterPool {
    pub fn fund(&mut self, amount: u128) -> Result<u128, ModuleError> {
        require_positive_u128(amount, "amount")?;
        self.balance = self.balance.saturating_add(amount);
        Ok(self.balance)
    }

    pub fn allow_target(&mut self, target: &str) -> Result<(), ModuleError> {
        require_non_empty(target, "target")?;
        self.allowed_targets.insert(target.to_string());
        Ok(())
    }

    pub fn sponsor(&mut self, target: &str, gas_cost: u128) -> Result<u128, ModuleError> {
        if !self.allowed_targets.contains(target) {
            return Err(ModuleError::Unauthorized(format!("Target '{target}' not sponsored")));
        }
        if self.balance < gas_cost {
            return Err(ModuleError::InsufficientBalance {
                available: self.balance,
                required: gas_cost,
            });
        }
        self.balance -= gas_cost;
        Ok(self.balance)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::IdentityAccess);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn sponsors_allowlisted_targets_within_balance() {
        let mut pool = PaymasterPool::default();
        pool.fund(100).unwrap();
        pool.allow_target("erc20::transfer").unwrap();
        assert_eq!(pool.sponsor("erc20::transfer", 30).unwrap(), 70);
        assert!(pool.sponsor("unknown::call", 10).is_err());
        assert!(pool.sponsor("erc20::transfer", 80).is_err());
    }
}
