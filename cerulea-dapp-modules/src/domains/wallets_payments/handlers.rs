use std::collections::{BTreeMap, BTreeSet};

use crate::types::ModuleError;

#[derive(Debug, Default)]
pub struct RelayerQuotaState {
    quotas: BTreeMap<String, (u128, u128)>,
    used_nonces: BTreeSet<String>,
}

impl RelayerQuotaState {
    pub fn set_quota(&mut self, account: &str, max_requests: u128) {
        let prev = self.quotas.get(account).map(|v| v.1).unwrap_or(0);
        self.quotas.insert(account.to_string(), (max_requests, prev));
    }

    pub fn relay(&mut self, account: &str, nonce: &str) -> Result<u128, ModuleError> {
        let nonce_key = format!("{account}:{nonce}");
        if self.used_nonces.contains(&nonce_key) {
            return Err(ModuleError::AlreadyExists("Relayer nonce reused".into()));
        }
        let (max, used) = self
            .quotas
            .get_mut(account)
            .ok_or_else(|| ModuleError::NotFound("Relayer quota missing".into()))?;
        if *used >= *max {
            return Err(ModuleError::LimitExceeded {
                current: *used + 1,
                limit: *max,
            });
        }
        *used += 1;
        self.used_nonces.insert(nonce_key);
        Ok(*max - *used)
    }
}

pub fn apply_coupon_discount(amount: u128, percent_off: u8) -> Result<u128, ModuleError> {
    if percent_off > 100 {
        return Err(ModuleError::InvalidInput("Discount percent must be 0..=100".into()));
    }
    Ok(amount - (amount * u128::from(percent_off)) / 100)
}
