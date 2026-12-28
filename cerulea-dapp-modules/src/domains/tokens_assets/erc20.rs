use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "erc20",
    title: "ERC-20 Token",
    raw_category: "tokens-assets",
    domain: DappDomain::TokensAssets,
    division: None,
    blurb: "Fungible token for payments, rewards, and fees.",
    depends_on: &[],
    entity_preset_count: 4,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["Token", "Balance", "Transfer", "Allowance"];

/// Keep the lightweight ledger alias exported for backward compatibility.
pub use super::handlers::Erc20Ledger;

/// Zero address representation rejected for transfers, approvals, and mints.
pub const ZERO_ADDRESS: &str = "0x0000000000000000000000000000000000000000";

/// Sentinel representing an infinite ERC-20 allowance that is not decremented.
pub const INFINITE_ALLOWANCE: u128 = u128::MAX;

/// Immutable metadata and supply settings supplied at token deployment.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Erc20Config {
    pub name: String,
    pub symbol: String,
    pub decimals: u8,
    pub max_supply: Option<u128>,
    pub initial_supply: u128,
    pub owner: String,
}

/// Typed event emitted on every state transition.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Erc20Event {
    Transfer { from: String, to: String, amount: u128 },
    Approval { owner: String, spender: String, amount: u128 },
    Mint { minter: String, to: String, amount: u128 },
    Burn { from: String, amount: u128 },
    Paused { by: String },
    Unpaused { by: String },
    AccountFrozen { by: String, account: String },
    AccountUnfrozen { by: String, account: String },
    MinterUpdated { by: String, account: String, enabled: bool },
    PauserUpdated { by: String, account: String, enabled: bool },
    OwnershipTransferInitiated { from: String, pending_owner: String },
    OwnershipTransferred { previous_owner: String, new_owner: String },
}

/// Event wrapper carrying monotonic sequence number.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LoggedErc20Event {
    pub seq: u64,
    pub event: Erc20Event,
}

/// Production-grade ERC-20 token engine with:
/// - metadata & optional hard supply cap
/// - checked arithmetic (overflow/underflow safe)
/// - finite & infinite allowances + safe increase/decrease
/// - EIP-2612 permit nonce & deadline replay protection
/// - atomic batch transfers (all-or-nothing)
/// - RBAC (two-step ownership, minters, pausers, account freeze)
/// - append-only typed event log
/// - supply invariant verifier
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Erc20Token {
    name: String,
    symbol: String,
    decimals: u8,
    max_supply: Option<u128>,
    total_supply: u128,
    owner: String,
    pending_owner: Option<String>,
    paused: bool,
    minters: BTreeSet<String>,
    pausers: BTreeSet<String>,
    frozen_accounts: BTreeSet<String>,
    balances: BTreeMap<String, u128>,
    allowances: BTreeMap<(String, String), u128>,
    permit_nonces: BTreeMap<String, u64>,
    events: Vec<LoggedErc20Event>,
}

fn validate_address(addr: &str, label: &str) -> Result<(), ModuleError> {
    require_non_empty(addr, label)?;
    let trimmed = addr.trim();
    if trimmed.eq_ignore_ascii_case(ZERO_ADDRESS) {
        return Err(ModuleError::InvalidInput(format!(
            "{label} cannot be the zero address."
        )));
    }
    Ok(())
}

impl Erc20Token {
    /// Deploys a new ERC-20 token, validating metadata and optional supply cap.
    pub fn new(config: Erc20Config) -> Result<Self, ModuleError> {
        require_non_empty(&config.name, "name")?;
        require_non_empty(&config.symbol, "symbol")?;
        if config.symbol.trim().len() > 16 {
            return Err(ModuleError::InvalidInput(
                "symbol must be at most 16 characters.".into(),
            ));
        }
        if config.decimals > 30 {
            return Err(ModuleError::InvalidInput(
                "decimals must be between 0 and 30.".into(),
            ));
        }
        validate_address(&config.owner, "owner")?;
        if let Some(cap) = config.max_supply {
            if config.initial_supply > cap {
                return Err(ModuleError::LimitExceeded {
                    current: config.initial_supply,
                    limit: cap,
                });
            }
        }

        let owner = config.owner.trim().to_string();
        let mut minters = BTreeSet::new();
        minters.insert(owner.clone());
        let mut pausers = BTreeSet::new();
        pausers.insert(owner.clone());

        let mut token = Self {
            name: config.name.trim().to_string(),
            symbol: config.symbol.trim().to_string(),
            decimals: config.decimals,
            max_supply: config.max_supply,
            total_supply: 0,
            owner: owner.clone(),
            pending_owner: None,
            paused: false,
            minters,
            pausers,
            frozen_accounts: BTreeSet::new(),
            balances: BTreeMap::new(),
            allowances: BTreeMap::new(),
            permit_nonces: BTreeMap::new(),
            events: Vec::new(),
        };

        if config.initial_supply > 0 {
            token.balances.insert(owner.clone(), config.initial_supply);
            token.total_supply = config.initial_supply;
            token.emit(Erc20Event::Transfer {
                from: ZERO_ADDRESS.to_string(),
                to: owner.clone(),
                amount: config.initial_supply,
            });
            token.emit(Erc20Event::Mint {
                minter: owner.clone(),
                to: owner,
                amount: config.initial_supply,
            });
        }

        Ok(token)
    }

    // ── Read-only views ──────────────────────────────────────────────────────

    pub fn name(&self) -> &str {
        &self.name
    }

    pub fn symbol(&self) -> &str {
        &self.symbol
    }

    pub fn decimals(&self) -> u8 {
        self.decimals
    }

    pub fn max_supply(&self) -> Option<u128> {
        self.max_supply
    }

    pub fn total_supply(&self) -> u128 {
        self.total_supply
    }

    pub fn owner(&self) -> &str {
        &self.owner
    }

    pub fn pending_owner(&self) -> Option<&str> {
        self.pending_owner.as_deref()
    }

    pub fn is_paused(&self) -> bool {
        self.paused
    }

    pub fn is_minter(&self, account: &str) -> bool {
        self.minters.contains(account)
    }

    pub fn is_pauser(&self, account: &str) -> bool {
        self.pausers.contains(account)
    }

    pub fn is_frozen(&self, account: &str) -> bool {
        self.frozen_accounts.contains(account)
    }

    pub fn balance_of(&self, account: &str) -> u128 {
        self.balances.get(account).copied().unwrap_or(0)
    }

    pub fn allowance(&self, owner: &str, spender: &str) -> u128 {
        self.allowances
            .get(&(owner.to_string(), spender.to_string()))
            .copied()
            .unwrap_or(0)
    }

    pub fn permit_nonce(&self, owner: &str) -> u64 {
        self.permit_nonces.get(owner).copied().unwrap_or(0)
    }

    pub fn holder_count(&self) -> usize {
        self.balances.values().filter(|&&b| b > 0).count()
    }

    pub fn events(&self) -> &[LoggedErc20Event] {
        &self.events
    }

    pub fn events_for_account(&self, account: &str) -> Vec<&LoggedErc20Event> {
        self.events
            .iter()
            .filter(|entry| match &entry.event {
                Erc20Event::Transfer { from, to, .. } => from == account || to == account,
                Erc20Event::Approval { owner, spender, .. } => owner == account || spender == account,
                Erc20Event::Mint { minter, to, .. } => minter == account || to == account,
                Erc20Event::Burn { from, .. } => from == account,
                Erc20Event::AccountFrozen { account: a, .. }
                | Erc20Event::AccountUnfrozen { account: a, .. }
                | Erc20Event::MinterUpdated { account: a, .. }
                | Erc20Event::PauserUpdated { account: a, .. } => a == account,
                Erc20Event::OwnershipTransferInitiated { from, pending_owner } => {
                    from == account || pending_owner == account
                }
                Erc20Event::OwnershipTransferred { previous_owner, new_owner } => {
                    previous_owner == account || new_owner == account
                }
                Erc20Event::Paused { by } | Erc20Event::Unpaused { by } => by == account,
            })
            .collect()
    }

    /// Confirms sum of all balances equals `total_supply` and respects `max_supply`.
    pub fn verify_supply_invariant(&self) -> Result<(), ModuleError> {
        let mut sum: u128 = 0;
        for &bal in self.balances.values() {
            sum = sum.checked_add(bal).ok_or_else(|| {
                ModuleError::InvalidInput("Balance sum overflowed u128.".into())
            })?;
        }
        if sum != self.total_supply {
            return Err(ModuleError::InvalidInput(format!(
                "Supply invariant broken: sum(balances)={sum} != total_supply={}",
                self.total_supply
            )));
        }
        if let Some(cap) = self.max_supply {
            if self.total_supply > cap {
                return Err(ModuleError::LimitExceeded {
                    current: self.total_supply,
                    limit: cap,
                });
            }
        }
        Ok(())
    }

    // ── Internal guards ──────────────────────────────────────────────────────

    fn emit(&mut self, event: Erc20Event) {
        let seq = (self.events.len() as u64) + 1;
        self.events.push(LoggedErc20Event { seq, event });
    }

    fn require_not_paused(&self) -> Result<(), ModuleError> {
        if self.paused {
            return Err(ModuleError::Unauthorized("Token transfers are paused.".into()));
        }
        Ok(())
    }

    fn require_not_frozen(&self, account: &str) -> Result<(), ModuleError> {
        if self.frozen_accounts.contains(account) {
            return Err(ModuleError::Unauthorized(format!(
                "Account '{account}' is frozen."
            )));
        }
        Ok(())
    }

    fn require_owner(&self, caller: &str) -> Result<(), ModuleError> {
        if self.owner != caller {
            return Err(ModuleError::Unauthorized("Caller is not the token owner.".into()));
        }
        Ok(())
    }

    fn internal_transfer(&mut self, from: &str, to: &str, amount: u128) -> Result<(), ModuleError> {
        validate_address(from, "from")?;
        validate_address(to, "to")?;
        self.require_not_frozen(from)?;
        self.require_not_frozen(to)?;

        if amount > 0 {
            let from_bal = self.balance_of(from);
            if from_bal < amount {
                return Err(ModuleError::InsufficientBalance {
                    available: from_bal,
                    required: amount,
                });
            }
            let to_bal = self.balance_of(to);
            let new_to = to_bal.checked_add(amount).ok_or_else(|| {
                ModuleError::InvalidInput("Recipient balance overflow.".into())
            })?;
            if from == to {
                // Self-transfer preserves balance and still emits Transfer event.
            } else {
                let new_from = from_bal - amount;
                if new_from == 0 {
                    self.balances.remove(from);
                } else {
                    self.balances.insert(from.to_string(), new_from);
                }
                self.balances.insert(to.to_string(), new_to);
            }
        }

        self.emit(Erc20Event::Transfer {
            from: from.to_string(),
            to: to.to_string(),
            amount,
        });
        Ok(())
    }

    fn spend_allowance(&mut self, owner: &str, spender: &str, amount: u128) -> Result<(), ModuleError> {
        let current = self.allowance(owner, spender);
        if current == INFINITE_ALLOWANCE {
            return Ok(());
        }
        if current < amount {
            return Err(ModuleError::InsufficientBalance {
                available: current,
                required: amount,
            });
        }
        let next = current - amount;
        self.set_allowance_raw(owner, spender, next);
        Ok(())
    }

    fn set_allowance_raw(&mut self, owner: &str, spender: &str, amount: u128) {
        let key = (owner.to_string(), spender.to_string());
        if amount == 0 {
            self.allowances.remove(&key);
        } else {
            self.allowances.insert(key, amount);
        }
        self.emit(Erc20Event::Approval {
            owner: owner.to_string(),
            spender: spender.to_string(),
            amount,
        });
    }

    // ── Core ERC-20 actions ──────────────────────────────────────────────────

    pub fn transfer(&mut self, caller: &str, to: &str, amount: u128) -> Result<(), ModuleError> {
        self.require_not_paused()?;
        self.internal_transfer(caller, to, amount)
    }

    pub fn approve(&mut self, caller: &str, spender: &str, amount: u128) -> Result<(), ModuleError> {
        self.require_not_paused()?;
        validate_address(caller, "owner")?;
        validate_address(spender, "spender")?;
        self.require_not_frozen(caller)?;
        self.set_allowance_raw(caller, spender, amount);
        Ok(())
    }

    pub fn increase_allowance(
        &mut self,
        caller: &str,
        spender: &str,
        added_value: u128,
    ) -> Result<u128, ModuleError> {
        self.require_not_paused()?;
        validate_address(caller, "owner")?;
        validate_address(spender, "spender")?;
        self.require_not_frozen(caller)?;
        let current = self.allowance(caller, spender);
        let next = current.checked_add(added_value).ok_or_else(|| {
            ModuleError::InvalidInput("Allowance overflow.".into())
        })?;
        self.set_allowance_raw(caller, spender, next);
        Ok(next)
    }

    pub fn decrease_allowance(
        &mut self,
        caller: &str,
        spender: &str,
        subtracted_value: u128,
    ) -> Result<u128, ModuleError> {
        self.require_not_paused()?;
        validate_address(caller, "owner")?;
        validate_address(spender, "spender")?;
        self.require_not_frozen(caller)?;
        let current = self.allowance(caller, spender);
        if current < subtracted_value {
            return Err(ModuleError::InsufficientBalance {
                available: current,
                required: subtracted_value,
            });
        }
        let next = current - subtracted_value;
        self.set_allowance_raw(caller, spender, next);
        Ok(next)
    }

    pub fn transfer_from(
        &mut self,
        caller: &str,
        from: &str,
        to: &str,
        amount: u128,
    ) -> Result<(), ModuleError> {
        self.require_not_paused()?;
        validate_address(caller, "spender")?;
        self.require_not_frozen(caller)?;
        self.spend_allowance(from, caller, amount)?;
        self.internal_transfer(from, to, amount)
    }

    /// EIP-2612 style gasless approval enforcing deadline and monotonic nonce.
    pub fn permit(
        &mut self,
        owner: &str,
        spender: &str,
        value: u128,
        deadline: u64,
        now: u64,
        expected_nonce: u64,
        signature_hash: &str,
    ) -> Result<u64, ModuleError> {
        self.require_not_paused()?;
        validate_address(owner, "owner")?;
        validate_address(spender, "spender")?;
        self.require_not_frozen(owner)?;
        require_non_empty(signature_hash, "signature_hash")?;
        if now > deadline {
            return Err(ModuleError::Expired("Permit deadline has expired.".into()));
        }
        let current_nonce = self.permit_nonce(owner);
        if expected_nonce != current_nonce {
            return Err(ModuleError::Unauthorized(format!(
                "Invalid permit nonce: expected {current_nonce}, got {expected_nonce}."
            )));
        }
        let next_nonce = current_nonce.checked_add(1).ok_or_else(|| {
            ModuleError::InvalidInput("Permit nonce overflow.".into())
        })?;
        self.permit_nonces.insert(owner.to_string(), next_nonce);
        self.set_allowance_raw(owner, spender, value);
        Ok(next_nonce)
    }

    /// Atomic multi-recipient transfer: pre-validates all items before mutating state.
    pub fn batch_transfer(
        &mut self,
        caller: &str,
        recipients: &[(&str, u128)],
    ) -> Result<(), ModuleError> {
        self.require_not_paused()?;
        validate_address(caller, "caller")?;
        self.require_not_frozen(caller)?;
        if recipients.is_empty() {
            return Err(ModuleError::InvalidInput("Batch transfer must not be empty.".into()));
        }

        let mut total_required: u128 = 0;
        for &(to, amount) in recipients {
            validate_address(to, "recipient")?;
            self.require_not_frozen(to)?;
            total_required = total_required.checked_add(amount).ok_or_else(|| {
                ModuleError::InvalidInput("Batch transfer total overflow.".into())
            })?;
        }
        let available = self.balance_of(caller);
        if available < total_required {
            return Err(ModuleError::InsufficientBalance {
                available,
                required: total_required,
            });
        }

        for &(to, amount) in recipients {
            self.internal_transfer(caller, to, amount)?;
        }
        Ok(())
    }

    // ── Mint & Burn ──────────────────────────────────────────────────────────

    pub fn mint(&mut self, caller: &str, to: &str, amount: u128) -> Result<u128, ModuleError> {
        self.require_not_paused()?;
        if !self.is_minter(caller) {
            return Err(ModuleError::Unauthorized("Caller does not have minter role.".into()));
        }
        validate_address(to, "to")?;
        self.require_not_frozen(to)?;
        if amount == 0 {
            return Err(ModuleError::InvalidInput("Mint amount must be greater than zero.".into()));
        }
        let new_supply = self.total_supply.checked_add(amount).ok_or_else(|| {
            ModuleError::InvalidInput("Total supply overflow.".into())
        })?;
        if let Some(cap) = self.max_supply {
            if new_supply > cap {
                return Err(ModuleError::LimitExceeded {
                    current: new_supply,
                    limit: cap,
                });
            }
        }
        let new_bal = self.balance_of(to).checked_add(amount).ok_or_else(|| {
            ModuleError::InvalidInput("Recipient balance overflow.".into())
        })?;
        self.total_supply = new_supply;
        self.balances.insert(to.to_string(), new_bal);
        self.emit(Erc20Event::Transfer {
            from: ZERO_ADDRESS.to_string(),
            to: to.to_string(),
            amount,
        });
        self.emit(Erc20Event::Mint {
            minter: caller.to_string(),
            to: to.to_string(),
            amount,
        });
        Ok(new_bal)
    }

    pub fn burn(&mut self, caller: &str, amount: u128) -> Result<u128, ModuleError> {
        self.require_not_paused()?;
        validate_address(caller, "caller")?;
        self.require_not_frozen(caller)?;
        if amount == 0 {
            return Err(ModuleError::InvalidInput("Burn amount must be greater than zero.".into()));
        }
        let bal = self.balance_of(caller);
        if bal < amount {
            return Err(ModuleError::InsufficientBalance {
                available: bal,
                required: amount,
            });
        }
        let next_bal = bal - amount;
        if next_bal == 0 {
            self.balances.remove(caller);
        } else {
            self.balances.insert(caller.to_string(), next_bal);
        }
        self.total_supply -= amount;
        self.emit(Erc20Event::Transfer {
            from: caller.to_string(),
            to: ZERO_ADDRESS.to_string(),
            amount,
        });
        self.emit(Erc20Event::Burn {
            from: caller.to_string(),
            amount,
        });
        Ok(next_bal)
    }

    pub fn burn_from(
        &mut self,
        caller: &str,
        from: &str,
        amount: u128,
    ) -> Result<u128, ModuleError> {
        self.require_not_paused()?;
        validate_address(caller, "caller")?;
        validate_address(from, "from")?;
        self.require_not_frozen(caller)?;
        self.require_not_frozen(from)?;
        if amount == 0 {
            return Err(ModuleError::InvalidInput("Burn amount must be greater than zero.".into()));
        }
        let bal = self.balance_of(from);
        if bal < amount {
            return Err(ModuleError::InsufficientBalance {
                available: bal,
                required: amount,
            });
        }
        self.spend_allowance(from, caller, amount)?;
        let next_bal = bal - amount;
        if next_bal == 0 {
            self.balances.remove(from);
        } else {
            self.balances.insert(from.to_string(), next_bal);
        }
        self.total_supply -= amount;
        self.emit(Erc20Event::Transfer {
            from: from.to_string(),
            to: ZERO_ADDRESS.to_string(),
            amount,
        });
        self.emit(Erc20Event::Burn {
            from: from.to_string(),
            amount,
        });
        Ok(next_bal)
    }

    // ── Governance, RBAC & Emergency Controls ────────────────────────────────

    pub fn pause(&mut self, caller: &str) -> Result<(), ModuleError> {
        if !self.is_pauser(caller) {
            return Err(ModuleError::Unauthorized("Caller does not have pauser role.".into()));
        }
        if self.paused {
            return Err(ModuleError::AlreadyExists("Token is already paused.".into()));
        }
        self.paused = true;
        self.emit(Erc20Event::Paused { by: caller.to_string() });
        Ok(())
    }

    pub fn unpause(&mut self, caller: &str) -> Result<(), ModuleError> {
        if !self.is_pauser(caller) {
            return Err(ModuleError::Unauthorized("Caller does not have pauser role.".into()));
        }
        if !self.paused {
            return Err(ModuleError::InvalidInput("Token is not paused.".into()));
        }
        self.paused = false;
        self.emit(Erc20Event::Unpaused { by: caller.to_string() });
        Ok(())
    }

    pub fn freeze_account(&mut self, caller: &str, account: &str) -> Result<(), ModuleError> {
        self.require_owner(caller)?;
        validate_address(account, "account")?;
        if !self.frozen_accounts.insert(account.to_string()) {
            return Err(ModuleError::AlreadyExists("Account is already frozen.".into()));
        }
        self.emit(Erc20Event::AccountFrozen {
            by: caller.to_string(),
            account: account.to_string(),
        });
        Ok(())
    }

    pub fn unfreeze_account(&mut self, caller: &str, account: &str) -> Result<(), ModuleError> {
        self.require_owner(caller)?;
        if !self.frozen_accounts.remove(account) {
            return Err(ModuleError::NotFound("Account is not frozen.".into()));
        }
        self.emit(Erc20Event::AccountUnfrozen {
            by: caller.to_string(),
            account: account.to_string(),
        });
        Ok(())
    }

    pub fn grant_minter(&mut self, caller: &str, account: &str) -> Result<(), ModuleError> {
        self.require_owner(caller)?;
        validate_address(account, "account")?;
        self.minters.insert(account.to_string());
        self.emit(Erc20Event::MinterUpdated {
            by: caller.to_string(),
            account: account.to_string(),
            enabled: true,
        });
        Ok(())
    }

    pub fn revoke_minter(&mut self, caller: &str, account: &str) -> Result<(), ModuleError> {
        self.require_owner(caller)?;
        self.minters.remove(account);
        self.emit(Erc20Event::MinterUpdated {
            by: caller.to_string(),
            account: account.to_string(),
            enabled: false,
        });
        Ok(())
    }

    pub fn grant_pauser(&mut self, caller: &str, account: &str) -> Result<(), ModuleError> {
        self.require_owner(caller)?;
        validate_address(account, "account")?;
        self.pausers.insert(account.to_string());
        self.emit(Erc20Event::PauserUpdated {
            by: caller.to_string(),
            account: account.to_string(),
            enabled: true,
        });
        Ok(())
    }

    pub fn revoke_pauser(&mut self, caller: &str, account: &str) -> Result<(), ModuleError> {
        self.require_owner(caller)?;
        self.pausers.remove(account);
        self.emit(Erc20Event::PauserUpdated {
            by: caller.to_string(),
            account: account.to_string(),
            enabled: false,
        });
        Ok(())
    }

    /// Two-step ownership transfer (step 1): owner nominates `new_owner`.
    pub fn transfer_ownership(&mut self, caller: &str, new_owner: &str) -> Result<(), ModuleError> {
        self.require_owner(caller)?;
        validate_address(new_owner, "new_owner")?;
        self.pending_owner = Some(new_owner.to_string());
        self.emit(Erc20Event::OwnershipTransferInitiated {
            from: caller.to_string(),
            pending_owner: new_owner.to_string(),
        });
        Ok(())
    }

    /// Two-step ownership transfer (step 2): nominated `pending_owner` accepts.
    pub fn accept_ownership(&mut self, caller: &str) -> Result<(), ModuleError> {
        let Some(pending) = self.pending_owner.clone() else {
            return Err(ModuleError::NotFound("No ownership transfer pending.".into()));
        };
        if pending != caller {
            return Err(ModuleError::Unauthorized("Caller is not the pending owner.".into()));
        }
        let previous = self.owner.clone();
        self.owner = pending.clone();
        self.pending_owner = None;
        self.minters.insert(pending.clone());
        self.pausers.insert(pending.clone());
        self.emit(Erc20Event::OwnershipTransferred {
            previous_owner: previous,
            new_owner: pending,
        });
        Ok(())
    }
}

/// Builds the full Blueprint fragment contributed by `erc20`.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![
            "transfer".to_string(),
            "approve".to_string(),
            "increase_allowance".to_string(),
            "decrease_allowance".to_string(),
            "transfer_from".to_string(),
            "permit".to_string(),
            "batch_transfer".to_string(),
            "mint".to_string(),
            "burn".to_string(),
            "burn_from".to_string(),
            "pause".to_string(),
            "unpause".to_string(),
            "freeze_account".to_string(),
            "unfreeze_account".to_string(),
            "grant_minter".to_string(),
            "revoke_minter".to_string(),
            "grant_pauser".to_string(),
            "revoke_pauser".to_string(),
            "transfer_ownership".to_string(),
            "accept_ownership".to_string(),
        ],
        params,
    }
}

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const ERC20_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "address", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "symbol", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "name", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "decimals", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
];
pub const BALANCE_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "owner", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "token", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "amount", field_type: "decimal", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "updatedAt", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
];
pub const TRANSFER_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "txHash", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "from", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "to", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "token", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "value", field_type: "decimal", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "timestamp", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
];
pub const ALLOWANCE_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "owner", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "spender", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "token", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "amount", field_type: "decimal", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

#[cfg(test)]
mod tests {
    use super::*;

    fn deploy(cap: Option<u128>, initial: u128) -> Erc20Token {
        Erc20Token::new(Erc20Config {
            name: "Cerulea Token".into(),
            symbol: "CRL".into(),
            decimals: 18,
            max_supply: cap,
            initial_supply: initial,
            owner: "owner".into(),
        })
        .unwrap()
    }

    #[test]
    fn builds_complete_blueprint_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, "erc20");
        assert_eq!(frag.domain, DappDomain::TokensAssets);
        assert_eq!(frag.collection_names.len(), 4);
        assert_eq!(frag.action_names.len(), 20);
    }

    #[test]
    fn rejects_invalid_deployment_metadata() {
        assert!(Erc20Token::new(Erc20Config {
            name: "".into(),
            symbol: "CRL".into(),
            decimals: 18,
            max_supply: None,
            initial_supply: 0,
            owner: "owner".into(),
        })
        .is_err());

        assert!(Erc20Token::new(Erc20Config {
            name: "Cerulea".into(),
            symbol: "WAYTOOLONGSYMBOLNAME".into(),
            decimals: 18,
            max_supply: None,
            initial_supply: 0,
            owner: "owner".into(),
        })
        .is_err());

        assert!(Erc20Token::new(Erc20Config {
            name: "Cerulea".into(),
            symbol: "CRL".into(),
            decimals: 31,
            max_supply: None,
            initial_supply: 0,
            owner: "owner".into(),
        })
        .is_err());

        assert!(Erc20Token::new(Erc20Config {
            name: "Cerulea".into(),
            symbol: "CRL".into(),
            decimals: 18,
            max_supply: Some(100),
            initial_supply: 101,
            owner: "owner".into(),
        })
        .is_err());

        assert!(Erc20Token::new(Erc20Config {
            name: "Cerulea".into(),
            symbol: "CRL".into(),
            decimals: 18,
            max_supply: None,
            initial_supply: 0,
            owner: ZERO_ADDRESS.into(),
        })
        .is_err());
    }

    #[test]
    fn initial_supply_sets_owner_balance_and_emits_events() {
        let token = deploy(Some(1_000), 250);
        assert_eq!(token.name(), "Cerulea Token");
        assert_eq!(token.symbol(), "CRL");
        assert_eq!(token.decimals(), 18);
        assert_eq!(token.total_supply(), 250);
        assert_eq!(token.balance_of("owner"), 250);
        assert_eq!(token.holder_count(), 1);
        assert_eq!(token.events().len(), 2);
        token.verify_supply_invariant().unwrap();
    }

    #[test]
    fn transfers_handle_balances_zero_amount_and_self_transfer() {
        let mut token = deploy(None, 500);
        token.transfer("owner", "alice", 200).unwrap();
        assert_eq!(token.balance_of("owner"), 300);
        assert_eq!(token.balance_of("alice"), 200);
        assert_eq!(token.holder_count(), 2);

        // Zero-amount transfer succeeds as event-emitting no-op
        token.transfer("alice", "bob", 0).unwrap();
        assert_eq!(token.balance_of("bob"), 0);

        // Self-transfer preserves balance
        token.transfer("alice", "alice", 50).unwrap();
        assert_eq!(token.balance_of("alice"), 200);

        // Over-balance and zero-address fail
        assert!(matches!(
            token.transfer("alice", "bob", 201),
            Err(ModuleError::InsufficientBalance { available: 200, required: 201 })
        ));
        assert!(token.transfer("alice", ZERO_ADDRESS, 1).is_err());
        token.verify_supply_invariant().unwrap();
    }

    #[test]
    fn allowances_support_finite_infinite_and_safe_adjustments() {
        let mut token = deploy(None, 1_000);
        token.approve("owner", "spender", 100).unwrap();
        assert_eq!(token.allowance("owner", "spender"), 100);
        assert_eq!(token.increase_allowance("owner", "spender", 50).unwrap(), 150);
        assert_eq!(token.decrease_allowance("owner", "spender", 25).unwrap(), 125);
        assert!(token.decrease_allowance("owner", "spender", 200).is_err());

        token.transfer_from("spender", "owner", "alice", 100).unwrap();
        assert_eq!(token.allowance("owner", "spender"), 25);
        assert_eq!(token.balance_of("alice"), 100);
        assert!(token.transfer_from("spender", "owner", "alice", 30).is_err());

        // Infinite allowance does not decrement
        token.approve("owner", "router", INFINITE_ALLOWANCE).unwrap();
        token.transfer_from("router", "owner", "bob", 400).unwrap();
        assert_eq!(token.allowance("owner", "router"), INFINITE_ALLOWANCE);
        assert_eq!(token.balance_of("bob"), 400);
        token.verify_supply_invariant().unwrap();
    }

    #[test]
    fn permit_enforces_deadline_and_monotonic_nonce() {
        let mut token = deploy(None, 500);
        assert_eq!(token.permit_nonce("owner"), 0);
        assert!(token.permit("owner", "s", 100, 50, 60, 0, "0xsig").is_err());
        assert!(token.permit("owner", "s", 100, 100, 50, 1, "0xsig").is_err());
        assert!(token.permit("owner", "s", 100, 100, 50, 0, "").is_err());

        let next = token.permit("owner", "s", 150, 100, 50, 0, "0xsig1").unwrap();
        assert_eq!(next, 1);
        assert_eq!(token.allowance("owner", "s"), 150);
        // Replay with old nonce rejected
        assert!(token.permit("owner", "s", 200, 100, 50, 0, "0xsig1").is_err());
    }

    #[test]
    fn batch_transfer_is_atomic_on_error() {
        let mut token = deploy(None, 100);
        // Fails on zero address or insufficient total without partial debit
        assert!(token
            .batch_transfer("owner", &[("alice", 40), (ZERO_ADDRESS, 10)])
            .is_err());
        assert_eq!(token.balance_of("owner"), 100);
        assert_eq!(token.balance_of("alice"), 0);

        assert!(token
            .batch_transfer("owner", &[("alice", 60), ("bob", 50)])
            .is_err());
        assert_eq!(token.balance_of("owner"), 100);

        token
            .batch_transfer("owner", &[("alice", 30), ("bob", 70)])
            .unwrap();
        assert_eq!(token.balance_of("owner"), 0);
        assert_eq!(token.balance_of("alice"), 30);
        assert_eq!(token.balance_of("bob"), 70);
        assert_eq!(token.holder_count(), 2);
        token.verify_supply_invariant().unwrap();
    }

    #[test]
    fn mint_burn_and_burn_from_enforce_roles_and_supply_cap() {
        let mut token = deploy(Some(500), 100);
        assert!(token.mint("alice", "alice", 50).is_err());

        token.grant_minter("owner", "minter").unwrap();
        assert_eq!(token.mint("minter", "alice", 300).unwrap(), 300);
        assert_eq!(token.total_supply(), 400);
        assert!(matches!(
            token.mint("minter", "alice", 101),
            Err(ModuleError::LimitExceeded { current: 501, limit: 500 })
        ));

        token.revoke_minter("owner", "minter").unwrap();
        assert!(token.mint("minter", "alice", 10).is_err());

        assert_eq!(token.burn("alice", 100).unwrap(), 200);
        assert_eq!(token.total_supply(), 300);

        token.approve("alice", "burner", 80).unwrap();
        assert_eq!(token.burn_from("burner", "alice", 50).unwrap(), 150);
        assert_eq!(token.allowance("alice", "burner"), 30);
        assert_eq!(token.total_supply(), 250);
        assert!(token.burn_from("burner", "alice", 40).is_err());
        token.verify_supply_invariant().unwrap();
    }

    #[test]
    fn pause_freeze_and_two_step_ownership_work() {
        let mut token = deploy(None, 500);
        token.transfer("owner", "alice", 200).unwrap();

        // Pause blocks transfers, approvals, mints, burns
        assert!(token.pause("alice").is_err());
        token.grant_pauser("owner", "sec").unwrap();
        token.pause("sec").unwrap();
        assert!(token.is_paused());
        assert!(token.transfer("alice", "bob", 10).is_err());
        assert!(token.approve("alice", "bob", 10).is_err());
        assert!(token.mint("owner", "bob", 10).is_err());
        assert!(token.burn("alice", 10).is_err());
        token.unpause("sec").unwrap();

        // Freeze blocks both incoming and outgoing for frozen account
        token.freeze_account("owner", "alice").unwrap();
        assert!(token.transfer("alice", "bob", 10).is_err());
        assert!(token.transfer("owner", "alice", 10).is_err());
        token.unfreeze_account("owner", "alice").unwrap();
        token.transfer("alice", "bob", 10).unwrap();

        // Two-step ownership transfer
        token.transfer_ownership("owner", "new_owner").unwrap();
        assert_eq!(token.owner(), "owner");
        assert_eq!(token.pending_owner(), Some("new_owner"));
        assert!(token.accept_ownership("alice").is_err());
        token.accept_ownership("new_owner").unwrap();
        assert_eq!(token.owner(), "new_owner");
        assert!(token.is_minter("new_owner"));
        assert!(token.is_pauser("new_owner"));
        assert!(token.grant_minter("owner", "x").is_err());

        // Account event filtering returns real logged events
        assert!(token.events_for_account("alice").len() >= 4);
        token.verify_supply_invariant().unwrap();
    }

    #[test]
    fn routes_storage_and_generates_sql_ddl() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "rec-1".into());
        row.insert("address".into(), "onchain-val".into());
        row.insert("symbol".into(), "db-val".into());
        let (on_chain, local_db) = route_storage(ERC20_SCHEMA, &row);
        assert_eq!(on_chain.get("address").map(String::as_str), Some("onchain-val"));
        assert_eq!(local_db.get("address").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert!(sql_ddl("erc20", ERC20_SCHEMA).contains("DEFAULT 'stored_on_chain'"));
        assert!(!on_chain.contains_key("symbol"));
        assert_eq!(local_db.get("symbol").map(String::as_str), Some("db-val"));
    }
}
