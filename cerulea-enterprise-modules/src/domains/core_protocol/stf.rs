use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "stf",
    title: "State Transition Function",
    raw_category: "core-protocol",
    domain: "core_protocol",
    division: None,
    blurb: "Rules that apply transactions to state.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Stf"];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AccountState {
    pub balance: u128,
    pub nonce: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TransferTx {
    pub from: String,
    pub to: String,
    pub nonce: u64,
    pub amount: u128,
    pub fee: u128,
}

/// Deterministic state transition engine checking nonces, balances, fee deduction,
/// atomic execution, and state digest calculation.
pub struct StfEngine {
    fee_collector: String,
    block_height: u64,
    accounts: BTreeMap<String, AccountState>,
}

impl StfEngine {
    pub fn new(fee_collector: &str) -> Result<Self, EnterpriseError> {
        if fee_collector.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("fee_collector is required".into()));
        }
        Ok(Self {
            fee_collector: fee_collector.to_string(),
            block_height: 0,
            accounts: BTreeMap::new(),
        })
    }

    pub fn set_genesis_balance(&mut self, account: &str, balance: u128) -> Result<(), EnterpriseError> {
        if self.block_height > 0 {
            return Err(EnterpriseError::Restricted("genesis balances locked after block 0".into()));
        }
        self.accounts.insert(
            account.to_string(),
            AccountState { balance, nonce: 0 },
        );
        Ok(())
    }

    pub fn apply_tx(&mut self, tx: &TransferTx) -> Result<(), EnterpriseError> {
        if tx.amount == 0 {
            return Err(EnterpriseError::InvalidInput("transfer amount must be positive".into()));
        }
        let sender = self
            .accounts
            .get(&tx.from)
            .ok_or_else(|| EnterpriseError::NotFound(tx.from.clone()))?;
        if sender.nonce != tx.nonce {
            return Err(EnterpriseError::Restricted(format!(
                "invalid nonce: expected {}, got {}",
                sender.nonce, tx.nonce
            )));
        }
        let total_cost = tx
            .amount
            .checked_add(tx.fee)
            .ok_or_else(|| EnterpriseError::Overflow("cost overflow".into()))?;
        if sender.balance < total_cost {
            return Err(EnterpriseError::InsufficientFunds {
                available: sender.balance as i128,
                required: total_cost as i128,
            });
        }

        let sender_mut = self.accounts.get_mut(&tx.from).unwrap();
        sender_mut.balance -= total_cost;
        sender_mut.nonce += 1;

        self.accounts
            .entry(tx.to.clone())
            .or_insert(AccountState { balance: 0, nonce: 0 })
            .balance += tx.amount;

        if tx.fee > 0 {
            self.accounts
                .entry(self.fee_collector.clone())
                .or_insert(AccountState { balance: 0, nonce: 0 })
                .balance += tx.fee;
        }
        Ok(())
    }

    pub fn seal_block(&mut self) -> (u64, u64) {
        self.block_height += 1;
        (self.block_height, self.state_digest())
    }

    pub fn state_digest(&self) -> u64 {
        let mut h: u64 = 0xcbf29ce484222325;
        for (addr, st) in &self.accounts {
            for b in addr.bytes() {
                h ^= b as u64;
                h = h.wrapping_mul(0x100000001b3);
            }
            for b in st.balance.to_le_bytes() {
                h ^= b as u64;
                h = h.wrapping_mul(0x100000001b3);
            }
            for b in st.nonce.to_le_bytes() {
                h ^= b as u64;
                h = h.wrapping_mul(0x100000001b3);
            }
        }
        h
    }

    pub fn account(&self, addr: &str) -> Option<&AccountState> {
        self.accounts.get(addr)
    }

    pub fn block_height(&self) -> u64 {
        self.block_height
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
    fn applies_transfers_enforces_nonce_and_updates_digest() {
        let mut stf = StfEngine::new("fees").unwrap();
        stf.set_genesis_balance("alice", 1_000).unwrap();
        let before = stf.state_digest();

        let tx = TransferTx {
            from: "alice".into(),
            to: "bob".into(),
            nonce: 0,
            amount: 400,
            fee: 10,
        };
        stf.apply_tx(&tx).unwrap();
        assert_eq!(stf.account("alice").unwrap().balance, 590);
        assert_eq!(stf.account("alice").unwrap().nonce, 1);
        assert_eq!(stf.account("bob").unwrap().balance, 400);
        assert_eq!(stf.account("fees").unwrap().balance, 10);

        // Replay with stale nonce rejected
        assert!(matches!(stf.apply_tx(&tx), Err(EnterpriseError::Restricted(_))));

        let (height, after) = stf.seal_block();
        assert_eq!(height, 1);
        assert_ne!(before, after);
    }
}
