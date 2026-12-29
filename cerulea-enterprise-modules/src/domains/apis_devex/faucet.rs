use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "faucet",
    title: "Faucet",
    raw_category: "apis-devex",
    domain: "apis_devex",
    division: None,
    blurb: "Fund test accounts with small amounts.",
    depends_on: &["governance-economics"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Faucet"];
pub const ACTIONS: &[&str] = &["fund", "set_paused", "drip", "pool_balance", "history_count"];

pub const DRIP_RECEIPT_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "recipient", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "amount", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "dispensed_at", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DripReceipt {
    pub recipient: String,
    pub amount: u128,
    pub dispensed_at: u64,
}

/// Testnet faucet engine with pool balance accounting, per-address cooldowns,
/// daily global distribution cap, and admin pause toggle.
pub struct FaucetEngine {
    admin: String,
    pool_balance: u128,
    drip_amount: u128,
    cooldown_secs: u64,
    daily_cap: u128,
    day_index: u64,
    dispensed_today: u128,
    paused: bool,
    last_drip_by_addr: BTreeMap<String, u64>,
    history: Vec<DripReceipt>,
}

impl FaucetEngine {
    pub fn new(
        admin: &str,
        initial_balance: u128,
        drip_amount: u128,
        cooldown_secs: u64,
        daily_cap: u128,
    ) -> Result<Self, EnterpriseError> {
        if admin.trim().is_empty() || drip_amount == 0 || daily_cap == 0 {
            return Err(EnterpriseError::InvalidInput("admin, drip_amount, and daily_cap required".into()));
        }
        Ok(Self {
            admin: admin.to_string(),
            pool_balance: initial_balance,
            drip_amount,
            cooldown_secs,
            daily_cap,
            day_index: 0,
            dispensed_today: 0,
            paused: false,
            last_drip_by_addr: BTreeMap::new(),
            history: Vec::new(),
        })
    }

    pub fn fund(&mut self, amount: u128) -> Result<u128, EnterpriseError> {
        if amount == 0 {
            return Err(EnterpriseError::InvalidInput("amount must be positive".into()));
        }
        self.pool_balance = self
            .pool_balance
            .checked_add(amount)
            .ok_or_else(|| EnterpriseError::Overflow("faucet balance overflow".into()))?;
        Ok(self.pool_balance)
    }

    pub fn set_paused(&mut self, caller: &str, paused: bool) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can toggle pause".into()));
        }
        self.paused = paused;
        Ok(())
    }

    pub fn drip(&mut self, recipient: &str, now: u64) -> Result<DripReceipt, EnterpriseError> {
        if self.paused {
            return Err(EnterpriseError::Frozen("faucet is paused".into()));
        }
        let addr = recipient.to_ascii_lowercase();
        if addr.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("recipient is required".into()));
        }
        let today = now / 86_400;
        if today > self.day_index {
            self.day_index = today;
            self.dispensed_today = 0;
        }
        if let Some(&last) = self.last_drip_by_addr.get(&addr) {
            if now.saturating_sub(last) < self.cooldown_secs {
                return Err(EnterpriseError::Restricted("recipient cooldown active".into()));
            }
        }
        if self.dispensed_today.saturating_add(self.drip_amount) > self.daily_cap {
            return Err(EnterpriseError::Restricted("faucet daily cap reached".into()));
        }
        if self.pool_balance < self.drip_amount {
            return Err(EnterpriseError::InsufficientFunds {
                available: self.pool_balance as i128,
                required: self.drip_amount as i128,
            });
        }
        self.pool_balance -= self.drip_amount;
        self.dispensed_today += self.drip_amount;
        self.last_drip_by_addr.insert(addr.clone(), now);
        let receipt = DripReceipt {
            recipient: addr,
            amount: self.drip_amount,
            dispensed_at: now,
        };
        self.history.push(receipt.clone());
        Ok(receipt)
    }

    pub fn pool_balance(&self) -> u128 {
        self.pool_balance
    }

    pub fn history_count(&self) -> usize {
        self.history.len()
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
    fn enforces_cooldown_daily_cap_and_pause() {
        let mut faucet = FaucetEngine::new("ops", 500, 100, 3_600, 200).unwrap();
        let r1 = faucet.drip("0xAlice", 10).unwrap();
        assert_eq!(r1.amount, 100);
        assert!(matches!(
            faucet.drip("0xalice", 100),
            Err(EnterpriseError::Restricted(_))
        ));
        faucet.drip("0xBob", 20).unwrap();
        assert!(matches!(
            faucet.drip("0xCarol", 30),
            Err(EnterpriseError::Restricted(_))
        ));
        // Next day resets cap
        faucet.drip("0xCarol", 90_000).unwrap();
        assert_eq!(faucet.pool_balance(), 200);

        faucet.set_paused("ops", true).unwrap();
        assert!(matches!(
            faucet.drip("0xDave", 90_010),
            Err(EnterpriseError::Frozen(_))
        ));
    }
}
