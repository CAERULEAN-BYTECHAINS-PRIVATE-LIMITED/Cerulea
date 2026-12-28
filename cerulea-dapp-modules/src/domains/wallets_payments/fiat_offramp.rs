use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "fiat-offramp",
    title: "Fiat Off-Ramp",
    raw_category: "wallets-payments",
    domain: DappDomain::WalletsPayments,
    division: None,
    blurb: "Let users cash out to bank accounts or wallets.",
    depends_on: &["kyc"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub const ACTIONS: &[&str] = &[
    "create_order",
    "mark_settling",
    "complete_order",
    "fail_order",
    "get_order",
];

/// Builds the Blueprint fragment contributed by fiat-offramp.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OffRampQuote {
    pub currency: String,
    pub gross_amount: u128,
    pub fee: u128,
    pub net_payout: u128,
}

pub fn quote_offramp(currency: &str, gross_amount: u128, fee_bps: u16) -> Result<OffRampQuote, ModuleError> {
    require_non_empty(currency, "currency")?;
    require_positive_u128(gross_amount, "gross_amount")?;
    if fee_bps >= 10_000 {
        return Err(ModuleError::InvalidInput("fee_bps must be < 10000".into()));
    }
    let fee = gross_amount.saturating_mul(u128::from(fee_bps)) / 10_000;
    Ok(OffRampQuote {
        currency: currency.to_uppercase(),
        gross_amount,
        fee,
        net_payout: gross_amount - fee,
    })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OffRampStatus {
    Pending,
    Settling,
    Completed,
    Failed,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OffRampOrder {
    pub id: String,
    pub user_id: String,
    pub quote: OffRampQuote,
    pub bank_ref: String,
    pub status: OffRampStatus,
    pub payout_tx_ref: Option<String>,
    pub created_at: u64,
    pub updated_at: u64,
}

/// Stateful fiat off-ramp order engine enforcing min/daily caps and settlement transitions.
#[derive(Debug, Default)]
pub struct FiatOffRampEngine {
    orders: BTreeMap<String, OffRampOrder>,
    daily_volume: BTreeMap<String, u128>,
    min_withdrawal: u128,
    daily_cap: u128,
}

impl FiatOffRampEngine {
    pub fn new(min_withdrawal: u128, daily_cap: u128) -> Self {
        Self {
            orders: BTreeMap::new(),
            daily_volume: BTreeMap::new(),
            min_withdrawal,
            daily_cap,
        }
    }

    pub fn create_order(
        &mut self,
        id: &str,
        user_id: &str,
        currency: &str,
        gross_amount: u128,
        fee_bps: u16,
        bank_ref: &str,
        now: u64,
    ) -> Result<OffRampOrder, ModuleError> {
        require_non_empty(id, "id")?;
        require_non_empty(user_id, "user_id")?;
        require_non_empty(bank_ref, "bank_ref")?;
        if self.orders.contains_key(id) {
            return Err(ModuleError::AlreadyExists(format!("Order '{id}' already exists.")));
        }
        if gross_amount < self.min_withdrawal {
            return Err(ModuleError::InvalidInput("Amount is below minimum withdrawal.".into()));
        }
        let used = self.daily_volume.get(user_id).copied().unwrap_or(0);
        if self.daily_cap > 0 && used.saturating_add(gross_amount) > self.daily_cap {
            return Err(ModuleError::InvalidInput("Amount exceeds daily withdrawal cap.".into()));
        }
        let quote = quote_offramp(currency, gross_amount, fee_bps)?;
        let order = OffRampOrder {
            id: id.to_string(),
            user_id: user_id.to_string(),
            quote,
            bank_ref: bank_ref.to_string(),
            status: OffRampStatus::Pending,
            payout_tx_ref: None,
            created_at: now,
            updated_at: now,
        };
        self.daily_volume.insert(user_id.to_string(), used.saturating_add(gross_amount));
        self.orders.insert(id.to_string(), order.clone());
        Ok(order)
    }

    pub fn mark_settling(&mut self, id: &str, now: u64) -> Result<(), ModuleError> {
        let order = self
            .orders
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Order '{id}' not found.")))?;
        if order.status != OffRampStatus::Pending {
            return Err(ModuleError::InvalidInput("Only pending orders can enter settling.".into()));
        }
        order.status = OffRampStatus::Settling;
        order.updated_at = now;
        Ok(())
    }

    pub fn complete_order(&mut self, id: &str, payout_tx_ref: &str, now: u64) -> Result<(), ModuleError> {
        require_non_empty(payout_tx_ref, "payout_tx_ref")?;
        let order = self
            .orders
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Order '{id}' not found.")))?;
        if order.status != OffRampStatus::Settling {
            return Err(ModuleError::InvalidInput("Only settling orders can complete.".into()));
        }
        order.status = OffRampStatus::Completed;
        order.payout_tx_ref = Some(payout_tx_ref.to_string());
        order.updated_at = now;
        Ok(())
    }

    pub fn fail_order(&mut self, id: &str, now: u64) -> Result<(), ModuleError> {
        let order = self
            .orders
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Order '{id}' not found.")))?;
        if order.status == OffRampStatus::Completed {
            return Err(ModuleError::InvalidInput("Completed orders cannot fail.".into()));
        }
        order.status = OffRampStatus::Failed;
        order.updated_at = now;
        Ok(())
    }

    pub fn get_order(&self, id: &str) -> Option<&OffRampOrder> {
        self.orders.get(id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::WalletsPayments);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
        assert!(!frag.action_names.is_empty());
    }

    #[test]
    fn computes_net_fiat_offramp_payout() {
        let q = quote_offramp("usd", 1_000, 150).unwrap();
        assert_eq!((q.fee, q.net_payout), (15, 985));
    }

    #[test]
    fn engine_enforces_caps_and_settlement_lifecycle() {
        let mut engine = FiatOffRampEngine::new(100, 1_500);
        assert!(engine.create_order("o0", "u1", "usd", 50, 100, "bank-1", 10).is_err());
        engine.create_order("o1", "u1", "usd", 1_000, 100, "bank-1", 11).unwrap();
        assert!(engine.create_order("o2", "u1", "usd", 600, 100, "bank-1", 12).is_err());
        assert!(engine.complete_order("o1", "tx-1", 13).is_err());
        engine.mark_settling("o1", 14).unwrap();
        engine.complete_order("o1", "tx-1", 15).unwrap();
        assert_eq!(engine.get_order("o1").unwrap().status, OffRampStatus::Completed);
        assert!(engine.fail_order("o1", 16).is_err());
    }
}
