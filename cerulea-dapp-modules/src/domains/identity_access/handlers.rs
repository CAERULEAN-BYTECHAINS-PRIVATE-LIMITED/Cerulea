use std::collections::{BTreeMap, BTreeSet};

use crate::types::ModuleError;
use crate::validator::require_non_empty;

#[derive(Debug, Default)]
pub struct WalletAuthState {
    challenges: BTreeMap<String, (String, u64, bool)>,
}

impl WalletAuthState {
    pub fn issue_challenge(&mut self, nonce: &str, address: &str, expires_at: u64) -> Result<(), ModuleError> {
        require_non_empty(nonce, "nonce")?;
        require_non_empty(address, "address")?;
        self.challenges
            .insert(nonce.to_string(), (address.to_lowercase(), expires_at, false));
        Ok(())
    }

    pub fn consume_challenge(&mut self, nonce: &str, address: &str, now: u64) -> Result<(), ModuleError> {
        let entry = self
            .challenges
            .get_mut(nonce)
            .ok_or_else(|| ModuleError::NotFound("Challenge not found".into()))?;
        if entry.2 {
            return Err(ModuleError::Unauthorized("Challenge already consumed".into()));
        }
        if entry.0 != address.to_lowercase() {
            return Err(ModuleError::Unauthorized("Address does not match challenge".into()));
        }
        if now > entry.1 {
            return Err(ModuleError::Expired("Challenge expired".into()));
        }
        entry.2 = true;
        Ok(())
    }
}

#[derive(Debug, Clone)]
pub struct SessionKey {
    pub scopes: BTreeSet<String>,
    pub spend_limit: u128,
    pub spent: u128,
    pub expires_at: u64,
    pub revoked: bool,
}

impl SessionKey {
    pub fn authorize(&mut self, scope: &str, amount: u128, now: u64) -> Result<u128, ModuleError> {
        if self.revoked {
            return Err(ModuleError::Unauthorized("Session key revoked".into()));
        }
        if now > self.expires_at {
            return Err(ModuleError::Expired("Session key expired".into()));
        }
        if !self.scopes.contains(scope) {
            return Err(ModuleError::Unauthorized(format!("Missing scope '{scope}'")));
        }
        let next = self.spent.saturating_add(amount);
        if next > self.spend_limit {
            return Err(ModuleError::LimitExceeded {
                current: next,
                limit: self.spend_limit,
            });
        }
        self.spent = next;
        Ok(self.spend_limit - self.spent)
    }
}

#[derive(Debug, Default)]
pub struct RbacState {
    roles: BTreeMap<String, BTreeSet<String>>,
    members: BTreeMap<String, BTreeSet<String>>,
}

impl RbacState {
    pub fn define_role(&mut self, role: &str, perms: &[&str]) -> Result<(), ModuleError> {
        require_non_empty(role, "role")?;
        let set = perms.iter().map(|p| p.to_string()).collect();
        self.roles.insert(role.to_string(), set);
        Ok(())
    }

    pub fn assign_role(&mut self, account: &str, role: &str) -> Result<(), ModuleError> {
        if !self.roles.contains_key(role) {
            return Err(ModuleError::NotFound(format!("Role '{role}' not defined")));
        }
        self.members
            .entry(account.to_string())
            .or_default()
            .insert(role.to_string());
        Ok(())
    }

    pub fn check(&self, account: &str, perm: &str) -> bool {
        self.members
            .get(account)
            .map(|assigned| {
                assigned.iter().any(|r| {
                    self.roles
                        .get(r)
                        .map(|perms| perms.contains(perm) || perms.contains("*"))
                        .unwrap_or(false)
                })
            })
            .unwrap_or(false)
    }
}
