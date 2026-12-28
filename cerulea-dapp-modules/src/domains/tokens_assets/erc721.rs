use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "erc721",
    title: "ERC-721 NFT",
    raw_category: "tokens-assets",
    domain: DappDomain::TokensAssets,
    division: None,
    blurb: "Non fungible tokens for unique assets.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["Collection", "NFT"];

pub use super::handlers::Erc721Registry;

pub const ZERO_ADDRESS: &str = "0x0000000000000000000000000000000000000000";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Erc721Config {
    pub name: String,
    pub symbol: String,
    pub base_uri: String,
    pub max_supply: Option<u64>,
    pub royalty_bps: u16,
    pub royalty_receiver: Option<String>,
    pub owner: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Erc721Event {
    Transfer { from: String, to: String, token_id: String },
    Approval { owner: String, approved: String, token_id: String },
    ApprovalForAll { owner: String, operator: String, approved: bool },
    TokenUriUpdated { token_id: String, uri: String },
    Burn { from: String, token_id: String },
    Paused { by: String },
    Unpaused { by: String },
    MinterUpdated { by: String, account: String, enabled: bool },
    OwnershipTransferred { previous_owner: String, new_owner: String },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LoggedErc721Event {
    pub seq: u64,
    pub event: Erc721Event,
}

/// Production-grade ERC-721 NFT engine with approvals, operator delegation,
/// base/custom URIs, EIP-2981 royalty lookup, max supply cap, RBAC, pause,
/// burn, atomic batch transfers, typed event log, and ownership invariants.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Erc721Token {
    name: String,
    symbol: String,
    base_uri: String,
    max_supply: Option<u64>,
    royalty_bps: u16,
    royalty_receiver: String,
    owner: String,
    paused: bool,
    minters: BTreeSet<String>,
    total_minted: u64,
    owners: BTreeMap<String, String>,
    balances: BTreeMap<String, u64>,
    token_uris: BTreeMap<String, String>,
    token_approvals: BTreeMap<String, String>,
    operator_approvals: BTreeMap<(String, String), bool>,
    events: Vec<LoggedErc721Event>,
}

fn validate_addr(addr: &str, label: &str) -> Result<(), ModuleError> {
    require_non_empty(addr, label)?;
    if addr.trim().eq_ignore_ascii_case(ZERO_ADDRESS) {
        return Err(ModuleError::InvalidInput(format!("{label} cannot be the zero address.")));
    }
    Ok(())
}

impl Erc721Token {
    pub fn new(config: Erc721Config) -> Result<Self, ModuleError> {
        require_non_empty(&config.name, "name")?;
        require_non_empty(&config.symbol, "symbol")?;
        validate_addr(&config.owner, "owner")?;
        if config.royalty_bps > 10_000 {
            return Err(ModuleError::InvalidInput("royalty_bps must be 0..=10000.".into()));
        }
        let owner = config.owner.trim().to_string();
        let royalty_receiver = match config.royalty_receiver {
            Some(r) => {
                validate_addr(&r, "royalty_receiver")?;
                r.trim().to_string()
            }
            None => owner.clone(),
        };
        let mut minters = BTreeSet::new();
        minters.insert(owner.clone());
        Ok(Self {
            name: config.name.trim().to_string(),
            symbol: config.symbol.trim().to_string(),
            base_uri: config.base_uri.trim().to_string(),
            max_supply: config.max_supply,
            royalty_bps: config.royalty_bps,
            royalty_receiver,
            owner,
            paused: false,
            minters,
            total_minted: 0,
            owners: BTreeMap::new(),
            balances: BTreeMap::new(),
            token_uris: BTreeMap::new(),
            token_approvals: BTreeMap::new(),
            operator_approvals: BTreeMap::new(),
            events: Vec::new(),
        })
    }

    pub fn name(&self) -> &str { &self.name }
    pub fn symbol(&self) -> &str { &self.symbol }
    pub fn total_supply(&self) -> usize { self.owners.len() }
    pub fn is_paused(&self) -> bool { self.paused }
    pub fn owner(&self) -> &str { &self.owner }
    pub fn events(&self) -> &[LoggedErc721Event] { &self.events }

    pub fn balance_of(&self, account: &str) -> u64 {
        self.balances.get(account).copied().unwrap_or(0)
    }

    pub fn owner_of(&self, token_id: &str) -> Option<&str> {
        self.owners.get(token_id).map(|s| s.as_str())
    }

    pub fn get_approved(&self, token_id: &str) -> Option<&str> {
        self.token_approvals.get(token_id).map(|s| s.as_str())
    }

    pub fn is_approved_for_all(&self, owner: &str, operator: &str) -> bool {
        self.operator_approvals
            .get(&(owner.to_string(), operator.to_string()))
            .copied()
            .unwrap_or(false)
    }

    pub fn token_uri(&self, token_id: &str) -> Result<String, ModuleError> {
        if !self.owners.contains_key(token_id) {
            return Err(ModuleError::NotFound(format!("Token '{token_id}' not found.")));
        }
        if let Some(custom) = self.token_uris.get(token_id) {
            return Ok(custom.clone());
        }
        Ok(format!("{}{}", self.base_uri, token_id))
    }

    pub fn royalty_info(&self, token_id: &str, sale_price: u128) -> Result<(&str, u128), ModuleError> {
        if !self.owners.contains_key(token_id) {
            return Err(ModuleError::NotFound(format!("Token '{token_id}' not found.")));
        }
        let amount = sale_price.saturating_mul(u128::from(self.royalty_bps)) / 10_000;
        Ok((&self.royalty_receiver, amount))
    }

    pub fn verify_invariants(&self) -> Result<(), ModuleError> {
        let mut counted: BTreeMap<&str, u64> = BTreeMap::new();
        for owner in self.owners.values() {
            *counted.entry(owner.as_str()).or_insert(0) += 1;
        }
        for (acct, &bal) in &self.balances {
            if counted.get(acct.as_str()).copied().unwrap_or(0) != bal {
                return Err(ModuleError::InvalidInput(format!("Balance mismatch for '{acct}'.")));
            }
        }
        let sum: u64 = self.balances.values().copied().sum();
        if sum as usize != self.owners.len() {
            return Err(ModuleError::InvalidInput("Total balance sum does not match token count.".into()));
        }
        Ok(())
    }

    fn emit(&mut self, event: Erc721Event) {
        let seq = (self.events.len() as u64) + 1;
        self.events.push(LoggedErc721Event { seq, event });
    }

    fn require_not_paused(&self) -> Result<(), ModuleError> {
        if self.paused {
            return Err(ModuleError::Unauthorized("ERC-721 transfers are paused.".into()));
        }
        Ok(())
    }

    fn is_approved_or_owner(&self, caller: &str, token_id: &str) -> Result<String, ModuleError> {
        let owner = self
            .owners
            .get(token_id)
            .cloned()
            .ok_or_else(|| ModuleError::NotFound(format!("Token '{token_id}' not found.")))?;
        if owner == caller
            || self.get_approved(token_id) == Some(caller)
            || self.is_approved_for_all(&owner, caller)
        {
            return Ok(owner);
        }
        Err(ModuleError::Unauthorized("Caller is neither owner nor approved.".into()))
    }

    pub fn mint(
        &mut self,
        caller: &str,
        to: &str,
        token_id: &str,
        custom_uri: Option<String>,
    ) -> Result<(), ModuleError> {
        self.require_not_paused()?;
        if !self.minters.contains(caller) {
            return Err(ModuleError::Unauthorized("Caller does not have minter role.".into()));
        }
        validate_addr(to, "to")?;
        require_non_empty(token_id, "token_id")?;
        if self.owners.contains_key(token_id) {
            return Err(ModuleError::AlreadyExists(format!("Token '{token_id}' already exists.")));
        }
        if let Some(cap) = self.max_supply {
            if self.total_minted >= cap {
                return Err(ModuleError::LimitExceeded {
                    current: u128::from(self.total_minted) + 1,
                    limit: u128::from(cap),
                });
            }
        }
        self.owners.insert(token_id.to_string(), to.to_string());
        *self.balances.entry(to.to_string()).or_insert(0) += 1;
        self.total_minted = self.total_minted.saturating_add(1);
        if let Some(uri) = custom_uri {
            require_non_empty(&uri, "token_uri")?;
            self.token_uris.insert(token_id.to_string(), uri.clone());
            self.emit(Erc721Event::TokenUriUpdated { token_id: token_id.to_string(), uri });
        }
        self.emit(Erc721Event::Transfer {
            from: ZERO_ADDRESS.to_string(),
            to: to.to_string(),
            token_id: token_id.to_string(),
        });
        Ok(())
    }

    pub fn approve(&mut self, caller: &str, to: &str, token_id: &str) -> Result<(), ModuleError> {
        self.require_not_paused()?;
        let owner = self
            .owners
            .get(token_id)
            .cloned()
            .ok_or_else(|| ModuleError::NotFound(format!("Token '{token_id}' not found.")))?;
        if owner != caller && !self.is_approved_for_all(&owner, caller) {
            return Err(ModuleError::Unauthorized("Caller cannot approve this token.".into()));
        }
        if to == owner {
            return Err(ModuleError::InvalidInput("Cannot approve current owner.".into()));
        }
        if to.trim().is_empty() || to.eq_ignore_ascii_case(ZERO_ADDRESS) {
            self.token_approvals.remove(token_id);
        } else {
            self.token_approvals.insert(token_id.to_string(), to.to_string());
        }
        self.emit(Erc721Event::Approval {
            owner,
            approved: to.to_string(),
            token_id: token_id.to_string(),
        });
        Ok(())
    }

    pub fn set_approval_for_all(&mut self, caller: &str, operator: &str, approved: bool) -> Result<(), ModuleError> {
        self.require_not_paused()?;
        validate_addr(caller, "owner")?;
        validate_addr(operator, "operator")?;
        if caller == operator {
            return Err(ModuleError::InvalidInput("Cannot set approval for self.".into()));
        }
        let key = (caller.to_string(), operator.to_string());
        if approved {
            self.operator_approvals.insert(key, true);
        } else {
            self.operator_approvals.remove(&key);
        }
        self.emit(Erc721Event::ApprovalForAll {
            owner: caller.to_string(),
            operator: operator.to_string(),
            approved,
        });
        Ok(())
    }

    pub fn transfer_from(&mut self, caller: &str, from: &str, to: &str, token_id: &str) -> Result<(), ModuleError> {
        self.require_not_paused()?;
        validate_addr(to, "to")?;
        let owner = self.is_approved_or_owner(caller, token_id)?;
        if owner != from {
            return Err(ModuleError::Unauthorized("From address is not the token owner.".into()));
        }
        self.token_approvals.remove(token_id);
        if from != to {
            let from_bal = self.balance_of(from).saturating_sub(1);
            if from_bal == 0 {
                self.balances.remove(from);
            } else {
                self.balances.insert(from.to_string(), from_bal);
            }
            *self.balances.entry(to.to_string()).or_insert(0) += 1;
            self.owners.insert(token_id.to_string(), to.to_string());
        }
        self.emit(Erc721Event::Transfer {
            from: from.to_string(),
            to: to.to_string(),
            token_id: token_id.to_string(),
        });
        Ok(())
    }

    pub fn batch_transfer(&mut self, caller: &str, from: &str, to: &str, token_ids: &[&str]) -> Result<(), ModuleError> {
        self.require_not_paused()?;
        validate_addr(to, "to")?;
        if token_ids.is_empty() {
            return Err(ModuleError::InvalidInput("batch_transfer requires at least one token.".into()));
        }
        let mut seen = BTreeSet::new();
        for &id in token_ids {
            if !seen.insert(id) {
                return Err(ModuleError::InvalidInput(format!("Duplicate token_id '{id}' in batch.")));
            }
            let owner = self.is_approved_or_owner(caller, id)?;
            if owner != from {
                return Err(ModuleError::Unauthorized(format!("From address does not own '{id}'.")));
            }
        }
        for &id in token_ids {
            self.transfer_from(caller, from, to, id)?;
        }
        Ok(())
    }

    pub fn burn(&mut self, caller: &str, token_id: &str) -> Result<(), ModuleError> {
        self.require_not_paused()?;
        let owner = self.is_approved_or_owner(caller, token_id)?;
        self.owners.remove(token_id);
        self.token_approvals.remove(token_id);
        self.token_uris.remove(token_id);
        let next = self.balance_of(&owner).saturating_sub(1);
        if next == 0 {
            self.balances.remove(&owner);
        } else {
            self.balances.insert(owner.clone(), next);
        }
        self.emit(Erc721Event::Transfer {
            from: owner.clone(),
            to: ZERO_ADDRESS.to_string(),
            token_id: token_id.to_string(),
        });
        self.emit(Erc721Event::Burn { from: owner, token_id: token_id.to_string() });
        Ok(())
    }

    pub fn set_token_uri(&mut self, caller: &str, token_id: &str, uri: &str) -> Result<(), ModuleError> {
        if self.owner != caller && !self.minters.contains(caller) {
            return Err(ModuleError::Unauthorized("Not authorized to update token URI.".into()));
        }
        if !self.owners.contains_key(token_id) {
            return Err(ModuleError::NotFound(format!("Token '{token_id}' not found.")));
        }
        require_non_empty(uri, "uri")?;
        self.token_uris.insert(token_id.to_string(), uri.to_string());
        self.emit(Erc721Event::TokenUriUpdated { token_id: token_id.to_string(), uri: uri.to_string() });
        Ok(())
    }

    pub fn pause(&mut self, caller: &str) -> Result<(), ModuleError> {
        if self.owner != caller { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        self.paused = true;
        self.emit(Erc721Event::Paused { by: caller.to_string() });
        Ok(())
    }

    pub fn unpause(&mut self, caller: &str) -> Result<(), ModuleError> {
        if self.owner != caller { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        self.paused = false;
        self.emit(Erc721Event::Unpaused { by: caller.to_string() });
        Ok(())
    }

    pub fn grant_minter(&mut self, caller: &str, account: &str) -> Result<(), ModuleError> {
        if self.owner != caller { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        validate_addr(account, "account")?;
        self.minters.insert(account.to_string());
        self.emit(Erc721Event::MinterUpdated { by: caller.to_string(), account: account.to_string(), enabled: true });
        Ok(())
    }

    pub fn transfer_ownership(&mut self, caller: &str, new_owner: &str) -> Result<(), ModuleError> {
        if self.owner != caller { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        validate_addr(new_owner, "new_owner")?;
        let prev = self.owner.clone();
        self.owner = new_owner.to_string();
        self.minters.insert(new_owner.to_string());
        self.emit(Erc721Event::OwnershipTransferred { previous_owner: prev, new_owner: new_owner.to_string() });
        Ok(())
    }
}

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![
            "mint".into(), "approve".into(), "set_approval_for_all".into(),
            "transfer_from".into(), "batch_transfer".into(), "burn".into(),
            "set_token_uri".into(), "pause".into(), "unpause".into(),
            "grant_minter".into(), "transfer_ownership".into(),
        ],
        params,
    }
}

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const ERC721_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "address", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "name", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "symbol", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "royaltiesBp", field_type: "integer", storage: FieldStorage::Database, required: false, unique: false, private: false },
];
pub const NFT_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "collection", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "tokenId", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "owner", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "uri", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "metadata", field_type: "json", storage: FieldStorage::Database, required: false, unique: false, private: false },
];

#[cfg(test)]
mod tests {
    use super::*;

    fn deploy(cap: Option<u64>) -> Erc721Token {
        Erc721Token::new(Erc721Config {
            name: "Cerulea Pass".into(),
            symbol: "CPASS".into(),
            base_uri: "https://meta.cerulea.io/".into(),
            max_supply: cap,
            royalty_bps: 500,
            royalty_receiver: Some("treasury".into()),
            owner: "owner".into(),
        }).unwrap()
    }

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.collection_names.len(), 2);
        assert_eq!(frag.action_names.len(), 11);
    }

    #[test]
    fn enforces_max_supply_approvals_operator_and_clears_approval_on_transfer() {
        let mut nft = deploy(Some(2));
        nft.mint("owner", "alice", "1", None).unwrap();
        nft.mint("owner", "alice", "2", Some("ipfs://custom".into())).unwrap();
        assert!(nft.mint("owner", "alice", "3", None).is_err());
        assert_eq!(nft.token_uri("1").unwrap(), "https://meta.cerulea.io/1");
        assert_eq!(nft.token_uri("2").unwrap(), "ipfs://custom");
        assert_eq!(nft.royalty_info("1", 1_000).unwrap(), ("treasury", 50));

        nft.approve("alice", "bob", "1").unwrap();
        assert_eq!(nft.get_approved("1"), Some("bob"));
        nft.transfer_from("bob", "alice", "carol", "1").unwrap();
        assert_eq!(nft.owner_of("1"), Some("carol"));
        assert_eq!(nft.get_approved("1"), None);

        nft.set_approval_for_all("alice", "market", true).unwrap();
        nft.transfer_from("market", "alice", "dave", "2").unwrap();
        assert_eq!(nft.owner_of("2"), Some("dave"));
        nft.verify_invariants().unwrap();
    }

    #[test]
    fn atomic_batch_transfer_burn_and_pause_work() {
        let mut nft = deploy(None);
        nft.mint("owner", "alice", "1", None).unwrap();
        nft.mint("owner", "alice", "2", None).unwrap();
        assert!(nft.batch_transfer("alice", "alice", "bob", &["1", "999"]).is_err());
        assert_eq!(nft.owner_of("1"), Some("alice"));
        nft.batch_transfer("alice", "alice", "bob", &["1", "2"]).unwrap();
        assert_eq!(nft.balance_of("bob"), 2);

        nft.pause("owner").unwrap();
        assert!(nft.transfer_from("bob", "bob", "alice", "1").is_err());
        nft.unpause("owner").unwrap();

        nft.burn("bob", "1").unwrap();
        assert_eq!(nft.total_supply(), 1);
        assert_eq!(nft.owner_of("1"), None);
        nft.verify_invariants().unwrap();
    }

    #[test]
    fn routes_storage_and_generates_sql_ddl() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "rec-1".into());
        row.insert("address".into(), "onchain-val".into());
        row.insert("name".into(), "db-val".into());
        let (on_chain, local_db) = route_storage(ERC721_SCHEMA, &row);
        assert_eq!(on_chain.get("address").map(String::as_str), Some("onchain-val"));
        assert_eq!(local_db.get("address").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert!(sql_ddl("erc721", ERC721_SCHEMA).contains("DEFAULT 'stored_on_chain'"));
        assert!(!on_chain.contains_key("name"));
        assert_eq!(local_db.get("name").map(String::as_str), Some("db-val"));
    }
}
