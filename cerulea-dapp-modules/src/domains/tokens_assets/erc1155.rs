use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "erc1155",
    title: "ERC-1155 Multi-Token",
    raw_category: "tokens-assets",
    domain: DappDomain::TokensAssets,
    division: None,
    blurb: "Batch friendly multi token standard.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["MultiToken"];

pub const ZERO_ADDRESS: &str = "0x0000000000000000000000000000000000000000";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Erc1155Event {
    TransferSingle { operator: String, from: String, to: String, token_id: String, amount: u128 },
    TransferBatch { operator: String, from: String, to: String, items: Vec<(String, u128)> },
    ApprovalForAll { account: String, operator: String, approved: bool },
    UriUpdated { token_id: String, uri: String },
    Paused { by: String },
    Unpaused { by: String },
}

/// Production-grade ERC-1155 multi-token ledger supporting single & atomic batch
/// mint/transfer/burn, operator approvals, per-id supply caps & URIs, RBAC, pause,
/// typed event log, and supply invariants.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Erc1155Token {
    owner: String,
    base_uri: String,
    paused: bool,
    minters: BTreeSet<String>,
    balances: BTreeMap<(String, String), u128>,
    total_supply: BTreeMap<String, u128>,
    max_supply: BTreeMap<String, u128>,
    uris: BTreeMap<String, String>,
    operator_approvals: BTreeMap<(String, String), bool>,
    events: Vec<Erc1155Event>,
}

fn validate_addr(addr: &str, label: &str) -> Result<(), ModuleError> {
    require_non_empty(addr, label)?;
    if addr.trim().eq_ignore_ascii_case(ZERO_ADDRESS) {
        return Err(ModuleError::InvalidInput(format!("{label} cannot be the zero address.")));
    }
    Ok(())
}

impl Erc1155Token {
    pub fn new(owner: &str, base_uri: &str) -> Result<Self, ModuleError> {
        validate_addr(owner, "owner")?;
        let mut minters = BTreeSet::new();
        minters.insert(owner.trim().to_string());
        Ok(Self {
            owner: owner.trim().to_string(),
            base_uri: base_uri.trim().to_string(),
            paused: false,
            minters,
            balances: BTreeMap::new(),
            total_supply: BTreeMap::new(),
            max_supply: BTreeMap::new(),
            uris: BTreeMap::new(),
            operator_approvals: BTreeMap::new(),
            events: Vec::new(),
        })
    }

    pub fn balance_of(&self, account: &str, token_id: &str) -> u128 {
        self.balances.get(&(token_id.to_string(), account.to_string())).copied().unwrap_or(0)
    }

    pub fn balance_of_batch(&self, accounts: &[&str], token_ids: &[&str]) -> Result<Vec<u128>, ModuleError> {
        if accounts.len() != token_ids.len() {
            return Err(ModuleError::InvalidInput("accounts and token_ids length mismatch.".into()));
        }
        Ok(accounts.iter().zip(token_ids.iter()).map(|(a, t)| self.balance_of(a, t)).collect())
    }

    pub fn total_supply(&self, token_id: &str) -> u128 {
        self.total_supply.get(token_id).copied().unwrap_or(0)
    }

    pub fn uri(&self, token_id: &str) -> String {
        self.uris.get(token_id).cloned().unwrap_or_else(|| format!("{}{}", self.base_uri, token_id))
    }

    pub fn is_approved_for_all(&self, account: &str, operator: &str) -> bool {
        self.operator_approvals.get(&(account.to_string(), operator.to_string())).copied().unwrap_or(false)
    }

    pub fn events(&self) -> &[Erc1155Event] { &self.events }

    fn require_not_paused(&self) -> Result<(), ModuleError> {
        if self.paused { return Err(ModuleError::Unauthorized("ERC-1155 transfers are paused.".into())); }
        Ok(())
    }

    fn require_auth(&self, caller: &str, from: &str) -> Result<(), ModuleError> {
        if caller != from && !self.is_approved_for_all(from, caller) {
            return Err(ModuleError::Unauthorized("Caller is neither owner nor approved operator.".into()));
        }
        Ok(())
    }

    pub fn set_max_supply(&mut self, caller: &str, token_id: &str, cap: u128) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        require_non_empty(token_id, "token_id")?;
        let current = self.total_supply(token_id);
        if cap < current {
            return Err(ModuleError::LimitExceeded { current, limit: cap });
        }
        self.max_supply.insert(token_id.to_string(), cap);
        Ok(())
    }

    pub fn set_uri(&mut self, caller: &str, token_id: &str, uri: &str) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        require_non_empty(token_id, "token_id")?;
        require_non_empty(uri, "uri")?;
        self.uris.insert(token_id.to_string(), uri.to_string());
        self.events.push(Erc1155Event::UriUpdated { token_id: token_id.to_string(), uri: uri.to_string() });
        Ok(())
    }

    pub fn set_approval_for_all(&mut self, caller: &str, operator: &str, approved: bool) -> Result<(), ModuleError> {
        self.require_not_paused()?;
        validate_addr(caller, "caller")?;
        validate_addr(operator, "operator")?;
        if caller == operator { return Err(ModuleError::InvalidInput("Cannot approve self.".into())); }
        let key = (caller.to_string(), operator.to_string());
        if approved { self.operator_approvals.insert(key, true); } else { self.operator_approvals.remove(&key); }
        self.events.push(Erc1155Event::ApprovalForAll { account: caller.to_string(), operator: operator.to_string(), approved });
        Ok(())
    }

    pub fn mint(&mut self, caller: &str, to: &str, token_id: &str, amount: u128) -> Result<(), ModuleError> {
        self.require_not_paused()?;
        if !self.minters.contains(caller) { return Err(ModuleError::Unauthorized("Minter role required.".into())); }
        validate_addr(to, "to")?;
        require_non_empty(token_id, "token_id")?;
        require_positive_u128(amount, "amount")?;
        let next_supply = self.total_supply(token_id).checked_add(amount).ok_or_else(|| ModuleError::InvalidInput("Supply overflow.".into()))?;
        if let Some(&cap) = self.max_supply.get(token_id) {
            if next_supply > cap { return Err(ModuleError::LimitExceeded { current: next_supply, limit: cap }); }
        }
        let next_bal = self.balance_of(to, token_id).checked_add(amount).ok_or_else(|| ModuleError::InvalidInput("Balance overflow.".into()))?;
        self.total_supply.insert(token_id.to_string(), next_supply);
        self.balances.insert((token_id.to_string(), to.to_string()), next_bal);
        self.events.push(Erc1155Event::TransferSingle { operator: caller.to_string(), from: ZERO_ADDRESS.to_string(), to: to.to_string(), token_id: token_id.to_string(), amount });
        Ok(())
    }

    pub fn mint_batch(&mut self, caller: &str, to: &str, items: &[(&str, u128)]) -> Result<(), ModuleError> {
        self.require_not_paused()?;
        if !self.minters.contains(caller) { return Err(ModuleError::Unauthorized("Minter role required.".into())); }
        validate_addr(to, "to")?;
        if items.is_empty() { return Err(ModuleError::InvalidInput("Empty batch.".into())); }
        let mut planned: BTreeMap<&str, u128> = BTreeMap::new();
        for &(id, amt) in items {
            require_non_empty(id, "token_id")?;
            require_positive_u128(amt, "amount")?;
            let acc = planned.get(id).copied().unwrap_or(0).checked_add(amt).ok_or_else(|| ModuleError::InvalidInput("Overflow.".into()))?;
            let next_supply = self.total_supply(id).checked_add(acc).ok_or_else(|| ModuleError::InvalidInput("Supply overflow.".into()))?;
            if let Some(&cap) = self.max_supply.get(id) {
                if next_supply > cap { return Err(ModuleError::LimitExceeded { current: next_supply, limit: cap }); }
            }
            planned.insert(id, acc);
        }
        for &(id, amt) in items {
            let ns = self.total_supply(id) + amt;
            let nb = self.balance_of(to, id) + amt;
            self.total_supply.insert(id.to_string(), ns);
            self.balances.insert((id.to_string(), to.to_string()), nb);
        }
        self.events.push(Erc1155Event::TransferBatch {
            operator: caller.to_string(),
            from: ZERO_ADDRESS.to_string(),
            to: to.to_string(),
            items: items.iter().map(|&(id, a)| (id.to_string(), a)).collect(),
        });
        Ok(())
    }

    pub fn transfer_from(&mut self, caller: &str, from: &str, to: &str, token_id: &str, amount: u128) -> Result<(), ModuleError> {
        self.require_not_paused()?;
        self.require_auth(caller, from)?;
        validate_addr(to, "to")?;
        let avail = self.balance_of(from, token_id);
        if avail < amount { return Err(ModuleError::InsufficientBalance { available: avail, required: amount }); }
        if from != to && amount > 0 {
            let next_from = avail - amount;
            if next_from == 0 { self.balances.remove(&(token_id.to_string(), from.to_string())); }
            else { self.balances.insert((token_id.to_string(), from.to_string()), next_from); }
            let next_to = self.balance_of(to, token_id).checked_add(amount).ok_or_else(|| ModuleError::InvalidInput("Balance overflow.".into()))?;
            self.balances.insert((token_id.to_string(), to.to_string()), next_to);
        }
        self.events.push(Erc1155Event::TransferSingle { operator: caller.to_string(), from: from.to_string(), to: to.to_string(), token_id: token_id.to_string(), amount });
        Ok(())
    }

    pub fn transfer_batch(&mut self, caller: &str, from: &str, to: &str, items: &[(&str, u128)]) -> Result<(), ModuleError> {
        self.require_not_paused()?;
        self.require_auth(caller, from)?;
        validate_addr(to, "to")?;
        if items.is_empty() { return Err(ModuleError::InvalidInput("Empty batch.".into())); }
        let mut required: BTreeMap<&str, u128> = BTreeMap::new();
        for &(id, amt) in items {
            let acc = required.get(id).copied().unwrap_or(0).checked_add(amt).ok_or_else(|| ModuleError::InvalidInput("Overflow.".into()))?;
            if self.balance_of(from, id) < acc {
                return Err(ModuleError::InsufficientBalance { available: self.balance_of(from, id), required: acc });
            }
            required.insert(id, acc);
        }
        if from != to {
            for &(id, amt) in items {
                if amt == 0 { continue; }
                let nf = self.balance_of(from, id) - amt;
                if nf == 0 { self.balances.remove(&(id.to_string(), from.to_string())); }
                else { self.balances.insert((id.to_string(), from.to_string()), nf); }
                let nt = self.balance_of(to, id) + amt;
                self.balances.insert((id.to_string(), to.to_string()), nt);
            }
        }
        self.events.push(Erc1155Event::TransferBatch {
            operator: caller.to_string(),
            from: from.to_string(),
            to: to.to_string(),
            items: items.iter().map(|&(id, a)| (id.to_string(), a)).collect(),
        });
        Ok(())
    }

    pub fn burn(&mut self, caller: &str, from: &str, token_id: &str, amount: u128) -> Result<(), ModuleError> {
        self.require_not_paused()?;
        self.require_auth(caller, from)?;
        require_positive_u128(amount, "amount")?;
        let avail = self.balance_of(from, token_id);
        if avail < amount { return Err(ModuleError::InsufficientBalance { available: avail, required: amount }); }
        let nf = avail - amount;
        if nf == 0 { self.balances.remove(&(token_id.to_string(), from.to_string())); }
        else { self.balances.insert((token_id.to_string(), from.to_string()), nf); }
        let ns = self.total_supply(token_id).saturating_sub(amount);
        self.total_supply.insert(token_id.to_string(), ns);
        self.events.push(Erc1155Event::TransferSingle { operator: caller.to_string(), from: from.to_string(), to: ZERO_ADDRESS.to_string(), token_id: token_id.to_string(), amount });
        Ok(())
    }

    pub fn pause(&mut self, caller: &str) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        self.paused = true;
        self.events.push(Erc1155Event::Paused { by: caller.to_string() });
        Ok(())
    }

    pub fn unpause(&mut self, caller: &str) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        self.paused = false;
        self.events.push(Erc1155Event::Unpaused { by: caller.to_string() });
        Ok(())
    }

    pub fn verify_supply_invariants(&self) -> Result<(), ModuleError> {
        let mut sums: BTreeMap<&str, u128> = BTreeMap::new();
        for ((token_id, _acct), &bal) in &self.balances {
            *sums.entry(token_id.as_str()).or_insert(0) += bal;
        }
        for (id, &sup) in &self.total_supply {
            if sums.get(id.as_str()).copied().unwrap_or(0) != sup {
                return Err(ModuleError::InvalidInput(format!("Supply invariant failed for '{id}'.")));
            }
        }
        Ok(())
    }
}

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![
            "mint".into(), "mint_batch".into(), "transfer_from".into(),
            "transfer_batch".into(), "burn".into(), "set_approval_for_all".into(),
            "set_max_supply".into(), "set_uri".into(), "pause".into(), "unpause".into(),
        ],
        params,
    }
}

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const ERC1155_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "collection", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "tokenId", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "owner", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "quantity", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "uri", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: false },
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.collection_names.len(), 1);
        assert_eq!(frag.action_names.len(), 10);
    }

    #[test]
    fn batch_mint_atomic_transfer_burn_and_supply_cap_work() {
        let mut t = Erc1155Token::new("owner", "https://api.cerulea.io/").unwrap();
        t.set_max_supply("owner", "gold", 100).unwrap();
        assert!(t.mint_batch("owner", "alice", &[("gold", 60), ("gold", 50)]).is_err());
        assert_eq!(t.balance_of("alice", "gold"), 0);

        t.mint_batch("owner", "alice", &[("gold", 60), ("sword", 2)]).unwrap();
        t.set_approval_for_all("alice", "game", true).unwrap();
        assert!(t.transfer_batch("game", "alice", "bob", &[("gold", 50), ("gold", 20)]).is_err());
        assert_eq!(t.balance_of("alice", "gold"), 60);

        t.transfer_batch("game", "alice", "bob", &[("gold", 25), ("sword", 1)]).unwrap();
        assert_eq!(t.balance_of_batch(&["alice", "bob"], &["gold", "sword"]).unwrap(), vec![35, 1]);
        t.burn("bob", "bob", "gold", 10).unwrap();
        assert_eq!(t.total_supply("gold"), 50);
        t.verify_supply_invariants().unwrap();
    }

    #[test]
    fn routes_storage_and_generates_sql_ddl() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "rec-1".into());
        row.insert("owner".into(), "onchain-val".into());
        row.insert("collection".into(), "db-val".into());
        let (on_chain, local_db) = route_storage(ERC1155_SCHEMA, &row);
        assert_eq!(on_chain.get("owner").map(String::as_str), Some("onchain-val"));
        assert_eq!(local_db.get("owner").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert!(sql_ddl("erc1155", ERC1155_SCHEMA).contains("DEFAULT 'stored_on_chain'"));
        assert!(!on_chain.contains_key("collection"));
        assert_eq!(local_db.get("collection").map(String::as_str), Some("db-val"));
    }
}
