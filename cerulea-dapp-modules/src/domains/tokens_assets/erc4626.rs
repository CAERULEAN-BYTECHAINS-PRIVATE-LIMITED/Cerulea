use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "erc4626",
    title: "ERC-4626 Vault",
    raw_category: "tokens-assets",
    domain: DappDomain::TokensAssets,
    division: None,
    blurb: "Tokenized vault shares for strategies.",
    depends_on: &["erc20"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub use super::handlers::Erc4626Vault;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Erc4626Event {
    Deposit { caller: String, owner: String, assets: u128, shares: u128 },
    Withdraw { caller: String, receiver: String, owner: String, assets: u128, shares: u128 },
    YieldAccrued { by: String, assets_added: u128, new_total_assets: u128 },
    FeeCollected { receiver: String, shares: u128 },
    Paused { by: String },
    Unpaused { by: String },
}

/// Production-grade ERC-4626 tokenized vault engine with preview math,
/// virtual share inflation-attack guard, deposit cap, performance fees,
/// yield accrual, allowance-based withdrawals, pause, events, and invariants.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Erc4626TokenVault {
    owner: String,
    fee_receiver: String,
    performance_fee_bps: u16,
    max_total_assets: Option<u128>,
    paused: bool,
    total_assets: u128,
    total_shares: u128,
    shares: BTreeMap<String, u128>,
    allowances: BTreeMap<(String, String), u128>,
    events: Vec<Erc4626Event>,
}

const VIRTUAL_OFFSET: u128 = 1;

impl Erc4626TokenVault {
    pub fn new(
        owner: &str,
        fee_receiver: &str,
        performance_fee_bps: u16,
        max_total_assets: Option<u128>,
    ) -> Result<Self, ModuleError> {
        require_non_empty(owner, "owner")?;
        require_non_empty(fee_receiver, "fee_receiver")?;
        if performance_fee_bps > 5_000 {
            return Err(ModuleError::InvalidInput("performance_fee_bps must be <= 5000.".into()));
        }
        Ok(Self {
            owner: owner.to_string(),
            fee_receiver: fee_receiver.to_string(),
            performance_fee_bps,
            max_total_assets,
            paused: false,
            total_assets: 0,
            total_shares: 0,
            shares: BTreeMap::new(),
            allowances: BTreeMap::new(),
            events: Vec::new(),
        })
    }

    pub fn total_assets(&self) -> u128 { self.total_assets }
    pub fn total_shares(&self) -> u128 { self.total_shares }
    pub fn is_paused(&self) -> bool { self.paused }
    pub fn events(&self) -> &[Erc4626Event] { &self.events }
    pub fn shares_of(&self, account: &str) -> u128 { self.shares.get(account).copied().unwrap_or(0) }

    pub fn convert_to_shares(&self, assets: u128) -> u128 {
        assets.saturating_mul(self.total_shares + VIRTUAL_OFFSET) / (self.total_assets + VIRTUAL_OFFSET)
    }

    pub fn convert_to_assets(&self, shares: u128) -> u128 {
        shares.saturating_mul(self.total_assets + VIRTUAL_OFFSET) / (self.total_shares + VIRTUAL_OFFSET)
    }

    pub fn preview_deposit(&self, assets: u128) -> u128 { self.convert_to_shares(assets) }
    pub fn preview_redeem(&self, shares: u128) -> u128 { self.convert_to_assets(shares) }

    pub fn approve(&mut self, owner: &str, spender: &str, amount: u128) {
        self.allowances.insert((owner.to_string(), spender.to_string()), amount);
    }

    pub fn deposit(&mut self, caller: &str, receiver: &str, assets: u128) -> Result<u128, ModuleError> {
        if self.paused { return Err(ModuleError::Unauthorized("Vault deposits are paused.".into())); }
        require_non_empty(receiver, "receiver")?;
        require_positive_u128(assets, "assets")?;
        let next_assets = self.total_assets.checked_add(assets).ok_or_else(|| ModuleError::InvalidInput("Asset overflow.".into()))?;
        if let Some(cap) = self.max_total_assets {
            if next_assets > cap { return Err(ModuleError::LimitExceeded { current: next_assets, limit: cap }); }
        }
        let minted = self.preview_deposit(assets);
        if minted == 0 { return Err(ModuleError::InvalidInput("Deposit too small for 1 share.".into())); }
        self.total_assets = next_assets;
        self.total_shares = self.total_shares.saturating_add(minted);
        *self.shares.entry(receiver.to_string()).or_insert(0) += minted;
        self.events.push(Erc4626Event::Deposit { caller: caller.to_string(), owner: receiver.to_string(), assets, shares: minted });
        Ok(minted)
    }

    pub fn redeem(&mut self, caller: &str, receiver: &str, owner: &str, shares: u128) -> Result<u128, ModuleError> {
        if self.paused { return Err(ModuleError::Unauthorized("Vault withdrawals are paused.".into())); }
        require_non_empty(receiver, "receiver")?;
        require_positive_u128(shares, "shares")?;
        if caller != owner {
            let key = (owner.to_string(), caller.to_string());
            let allowed = self.allowances.get(&key).copied().unwrap_or(0);
            if allowed < shares { return Err(ModuleError::InsufficientBalance { available: allowed, required: shares }); }
            self.allowances.insert(key, allowed - shares);
        }
        let held = self.shares_of(owner);
        if held < shares { return Err(ModuleError::InsufficientBalance { available: held, required: shares }); }
        let assets = self.preview_redeem(shares).min(self.total_assets);
        let next_held = held - shares;
        if next_held == 0 { self.shares.remove(owner); } else { self.shares.insert(owner.to_string(), next_held); }
        self.total_shares -= shares;
        self.total_assets -= assets;
        self.events.push(Erc4626Event::Withdraw { caller: caller.to_string(), receiver: receiver.to_string(), owner: owner.to_string(), assets, shares });
        Ok(assets)
    }

    pub fn harvest_yield(&mut self, caller: &str, profit_assets: u128) -> Result<u128, ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        require_positive_u128(profit_assets, "profit_assets")?;
        let fee_assets = profit_assets.saturating_mul(u128::from(self.performance_fee_bps)) / 10_000;
        self.total_assets = self.total_assets.checked_add(profit_assets).ok_or_else(|| ModuleError::InvalidInput("Asset overflow.".into()))?;
        let fee_shares = if fee_assets > 0 { self.convert_to_shares(fee_assets) } else { 0 };
        if fee_shares > 0 {
            self.total_shares = self.total_shares.saturating_add(fee_shares);
            *self.shares.entry(self.fee_receiver.clone()).or_insert(0) += fee_shares;
            self.events.push(Erc4626Event::FeeCollected { receiver: self.fee_receiver.clone(), shares: fee_shares });
        }
        self.events.push(Erc4626Event::YieldAccrued { by: caller.to_string(), assets_added: profit_assets, new_total_assets: self.total_assets });
        Ok(fee_shares)
    }

    pub fn pause(&mut self, caller: &str) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        self.paused = true;
        self.events.push(Erc4626Event::Paused { by: caller.to_string() });
        Ok(())
    }

    pub fn unpause(&mut self, caller: &str) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        self.paused = false;
        self.events.push(Erc4626Event::Unpaused { by: caller.to_string() });
        Ok(())
    }

    pub fn verify_invariants(&self) -> Result<(), ModuleError> {
        let sum: u128 = self.shares.values().copied().sum();
        if sum != self.total_shares {
            return Err(ModuleError::InvalidInput("Share sum does not match total_shares.".into()));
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
            "deposit".into(), "redeem".into(), "approve".into(),
            "harvest_yield".into(), "pause".into(), "unpause".into(),
        ],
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
        assert_eq!(frag.action_names.len(), 6);
    }

    #[test]
    fn deposit_yield_fee_and_allowance_redeem_work() {
        let mut vault = Erc4626TokenVault::new("owner", "fees", 1_000, Some(10_000)).unwrap();
        let shares = vault.deposit("alice", "alice", 1_000).unwrap();
        assert_eq!(shares, 1_000);
        let fee_shares = vault.harvest_yield("owner", 500).unwrap();
        assert!(fee_shares > 0);
        assert_eq!(vault.total_assets(), 1_500);

        vault.approve("alice", "router", 200);
        let out = vault.redeem("router", "bob", "alice", 200).unwrap();
        assert!(out > 200);
        assert!(vault.deposit("alice", "alice", 20_000).is_err());
        vault.verify_invariants().unwrap();
    }
}
