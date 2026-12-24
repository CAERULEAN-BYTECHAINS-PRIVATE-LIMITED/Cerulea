use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "dev-wallet",
    title: "Developer Wallet",
    raw_category: "DevEx",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Ephemeral wallet with funded test accounts.",
    depends_on: &["local-chain-devnet"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by dev-wallet.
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
pub struct EphemeralAccount {
    pub address: String,
    pub balance: u128,
    pub nonce: u64,
}

/// Ephemeral developer wallet with funded test accounts and nonce tracking.
#[derive(Debug, Default)]
pub struct DevWalletEngine {
    accounts: BTreeMap<String, EphemeralAccount>,
}

impl DevWalletEngine {
    pub fn fund_account(&mut self, address: &str, amount: u128) -> Result<u128, ModuleError> {
        require_non_empty(address, "address")?;
        require_positive_u128(amount, "amount")?;
        let acct = self.accounts.entry(address.to_string()).or_insert(EphemeralAccount { address: address.to_string(), balance: 0, nonce: 0 });
        acct.balance = acct.balance.saturating_add(amount);
        Ok(acct.balance)
    }

    pub fn sign_and_debit(&mut self, address: &str, cost: u128) -> Result<u64, ModuleError> {
        let acct = self.accounts.get_mut(address).ok_or_else(|| ModuleError::NotFound("Test account not found.".into()))?;
        if acct.balance < cost {
            return Err(ModuleError::InsufficientBalance { available: acct.balance, required: cost });
        }
        acct.balance -= cost;
        let used_nonce = acct.nonce;
        acct.nonce += 1;
        Ok(used_nonce)
    }

    pub fn account(&self, address: &str) -> Option<&EphemeralAccount> { self.accounts.get(address) }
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
    fn funds_debits_and_increments_nonces() {
        let mut w = DevWalletEngine::default();
        w.fund_account("0xdev1", 1_000).unwrap();
        assert_eq!(w.sign_and_debit("0xdev1", 250).unwrap(), 0);
        assert_eq!(w.sign_and_debit("0xdev1", 250).unwrap(), 1);
        assert!(w.sign_and_debit("0xdev1", 600).is_err());
    }
}
