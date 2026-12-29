use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "aa-policy-wallet",
    title: "Account Abstraction Policy Wallet",
    raw_category: "Wallets & Accounts",
    domain: "wallets_accounts",
    division: None,
    blurb: "Programmable wallets with policy enforcement.",
    depends_on: &["evm-config"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["AAPolicy"];
pub const ACTIONS: &[&str] = &["allow_target", "execute"];

pub const AA_POLICY_WALLET_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "wallet_address", field_type: "address", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "allowed_target", field_type: "address", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "daily_limit", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "policy_notes", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: true },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

/// Policy-gated smart wallet enforcing daily spend limits and target allowlist.
pub struct AaPolicyWallet {
    owner: String,
    daily_limit: u128,
    day_index: u64,
    spent_today: u128,
    allowlist: BTreeSet<String>,
}

impl AaPolicyWallet {
    pub fn new(owner: &str, daily_limit: u128) -> Result<Self, EnterpriseError> {
        if owner.trim().is_empty() || daily_limit == 0 {
            return Err(EnterpriseError::InvalidInput("owner and positive daily_limit required".into()));
        }
        Ok(Self { owner: owner.to_string(), daily_limit, day_index: 0, spent_today: 0, allowlist: BTreeSet::new() })
    }

    pub fn allow_target(&mut self, caller: &str, target: &str) -> Result<(), EnterpriseError> {
        if caller != self.owner {
            return Err(EnterpriseError::Unauthorized("only owner can allow targets".into()));
        }
        self.allowlist.insert(target.to_ascii_lowercase());
        Ok(())
    }

    pub fn execute(&mut self, target: &str, amount: u128, now: u64) -> Result<u128, EnterpriseError> {
        let norm = target.to_ascii_lowercase();
        if !self.allowlist.contains(&norm) {
            return Err(EnterpriseError::Restricted("target not allowlisted".into()));
        }
        let today = now / 86_400;
        if today > self.day_index {
            self.day_index = today;
            self.spent_today = 0;
        }
        if self.spent_today.saturating_add(amount) > self.daily_limit {
            return Err(EnterpriseError::Restricted("daily spend limit exceeded".into()));
        }
        self.spent_today += amount;
        Ok(self.daily_limit - self.spent_today)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn enforces_allowlist_and_daily_spend_cap() {
        let mut w = AaPolicyWallet::new("owner", 1_000).unwrap();
        assert!(matches!(w.execute("0xVendor", 100, 10), Err(EnterpriseError::Restricted(_))));
        w.allow_target("owner", "0xVendor").unwrap();
        assert_eq!(w.execute("0xvendor", 700, 10).unwrap(), 300);
        assert!(matches!(w.execute("0xvendor", 400, 20), Err(EnterpriseError::Restricted(_))));
        assert_eq!(w.execute("0xvendor", 400, 90_000).unwrap(), 600);
    }
}
