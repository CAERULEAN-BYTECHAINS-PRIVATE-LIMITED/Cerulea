use std::collections::BTreeMap;

use crate::types::ModuleError;
use crate::validator::require_positive_u128;

#[derive(Debug, Default)]
pub struct Erc20Ledger {
    pub total_supply: u128,
    balances: BTreeMap<String, u128>,
}

impl Erc20Ledger {
    pub fn balance_of(&self, account: &str) -> u128 {
        self.balances.get(account).copied().unwrap_or(0)
    }

    pub fn mint(&mut self, to: &str, amount: u128) -> Result<u128, ModuleError> {
        require_positive_u128(amount, "mint amount")?;
        let next = self.balance_of(to).saturating_add(amount);
        self.balances.insert(to.to_string(), next);
        self.total_supply = self.total_supply.saturating_add(amount);
        Ok(next)
    }

    pub fn transfer(&mut self, from: &str, to: &str, amount: u128) -> Result<(), ModuleError> {
        require_positive_u128(amount, "transfer amount")?;
        let available = self.balance_of(from);
        if available < amount {
            return Err(ModuleError::InsufficientBalance {
                available,
                required: amount,
            });
        }
        self.balances.insert(from.to_string(), available - amount);
        let to_next = self.balance_of(to).saturating_add(amount);
        self.balances.insert(to.to_string(), to_next);
        Ok(())
    }

    pub fn burn(&mut self, from: &str, amount: u128) -> Result<u128, ModuleError> {
        require_positive_u128(amount, "burn amount")?;
        let available = self.balance_of(from);
        if available < amount {
            return Err(ModuleError::InsufficientBalance {
                available,
                required: amount,
            });
        }
        let next = available - amount;
        self.balances.insert(from.to_string(), next);
        self.total_supply = self.total_supply.saturating_sub(amount);
        Ok(next)
    }
}

#[derive(Debug, Default)]
pub struct Erc721Registry {
    owners: BTreeMap<String, String>,
}

impl Erc721Registry {
    pub fn mint(&mut self, token_id: &str, to: &str) -> Result<(), ModuleError> {
        if self.owners.contains_key(token_id) {
            return Err(ModuleError::AlreadyExists(format!("Token '{token_id}' already minted")));
        }
        self.owners.insert(token_id.to_string(), to.to_string());
        Ok(())
    }

    pub fn transfer(&mut self, token_id: &str, from: &str, to: &str) -> Result<(), ModuleError> {
        let owner = self
            .owners
            .get_mut(token_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Token '{token_id}' not found")))?;
        if owner != from {
            return Err(ModuleError::Unauthorized("Sender does not own token".into()));
        }
        *owner = to.to_string();
        Ok(())
    }

    pub fn owner_of(&self, token_id: &str) -> Option<&str> {
        self.owners.get(token_id).map(|s| s.as_str())
    }
}

#[derive(Debug, Default)]
pub struct Erc4626Vault {
    pub total_assets: u128,
    pub total_shares: u128,
    shares: BTreeMap<String, u128>,
}

impl Erc4626Vault {
    pub fn deposit(&mut self, account: &str, assets: u128) -> Result<u128, ModuleError> {
        require_positive_u128(assets, "assets")?;
        let minted = if self.total_shares == 0 || self.total_assets == 0 {
            assets
        } else {
            assets.saturating_mul(self.total_shares) / self.total_assets
        };
        self.total_assets = self.total_assets.saturating_add(assets);
        self.total_shares = self.total_shares.saturating_add(minted);
        *self.shares.entry(account.to_string()).or_insert(0) += minted;
        Ok(minted)
    }

    pub fn redeem(&mut self, account: &str, share_amount: u128) -> Result<u128, ModuleError> {
        require_positive_u128(share_amount, "shares")?;
        let held = self.shares.get(account).copied().unwrap_or(0);
        if held < share_amount || self.total_shares == 0 {
            return Err(ModuleError::InsufficientBalance {
                available: held,
                required: share_amount,
            });
        }
        let assets = share_amount.saturating_mul(self.total_assets) / self.total_shares;
        self.shares.insert(account.to_string(), held - share_amount);
        self.total_shares -= share_amount;
        self.total_assets -= assets;
        Ok(assets)
    }
}
