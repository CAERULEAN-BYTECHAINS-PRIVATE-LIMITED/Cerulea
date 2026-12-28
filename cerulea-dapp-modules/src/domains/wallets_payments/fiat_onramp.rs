use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "fiat-onramp",
    title: "Fiat On-Ramp",
    raw_category: "wallets-payments",
    domain: DappDomain::WalletsPayments,
    division: None,
    blurb: "Convert local currency to crypto inside the app.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["Fiat Onramp"];

pub const ACTIONS: &[&str] = &[
    "open_order",
    "confirm_payment",
    "settle_crypto",
    "cancel_order",
    "get_order",
];

/// Builds the Blueprint fragment contributed by fiat-onramp.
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
pub struct OnRampOrder {
    pub order_id: String,
    pub currency: String,
    pub fiat_amount: u128,
    pub fee: u128,
    pub net_amount: u128,
}

pub fn create_onramp_order(
    order_id: &str,
    currency: &str,
    fiat_amount: u128,
    fee_bps: u16,
) -> Result<OnRampOrder, ModuleError> {
    require_non_empty(order_id, "order_id")?;
    require_non_empty(currency, "currency")?;
    require_positive_u128(fiat_amount, "fiat_amount")?;
    if fee_bps >= 10_000 {
        return Err(ModuleError::InvalidInput("fee_bps must be < 10000".into()));
    }
    let fee = fiat_amount.saturating_mul(u128::from(fee_bps)) / 10_000;
    Ok(OnRampOrder {
        order_id: order_id.to_string(),
        currency: currency.to_uppercase(),
        fiat_amount,
        fee,
        net_amount: fiat_amount - fee,
    })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OnRampStatus {
    AwaitingFiat,
    FiatReceived,
    Settled,
    Cancelled,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ManagedOnRampOrder {
    pub order: OnRampOrder,
    pub user_id: String,
    pub provider_ref: Option<String>,
    pub settlement_tx: Option<String>,
    pub status: OnRampStatus,
    pub updated_at: u64,
}

/// Stateful fiat on-ramp engine tracking fiat capture and crypto settlement.
#[derive(Debug, Default)]
pub struct FiatOnRampEngine {
    orders: BTreeMap<String, ManagedOnRampOrder>,
}

impl FiatOnRampEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn open_order(
        &mut self,
        order_id: &str,
        user_id: &str,
        currency: &str,
        fiat_amount: u128,
        fee_bps: u16,
        now: u64,
    ) -> Result<ManagedOnRampOrder, ModuleError> {
        require_non_empty(user_id, "user_id")?;
        if self.orders.contains_key(order_id) {
            return Err(ModuleError::AlreadyExists(format!("Order '{order_id}' already exists.")));
        }
        let order = create_onramp_order(order_id, currency, fiat_amount, fee_bps)?;
        let managed = ManagedOnRampOrder {
            order,
            user_id: user_id.to_string(),
            provider_ref: None,
            settlement_tx: None,
            status: OnRampStatus::AwaitingFiat,
            updated_at: now,
        };
        self.orders.insert(order_id.to_string(), managed.clone());
        Ok(managed)
    }

    pub fn confirm_payment(&mut self, order_id: &str, provider_ref: &str, now: u64) -> Result<(), ModuleError> {
        require_non_empty(provider_ref, "provider_ref")?;
        let item = self
            .orders
            .get_mut(order_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Order '{order_id}' not found.")))?;
        if item.status != OnRampStatus::AwaitingFiat {
            return Err(ModuleError::InvalidInput("Order is not awaiting fiat payment.".into()));
        }
        item.provider_ref = Some(provider_ref.to_string());
        item.status = OnRampStatus::FiatReceived;
        item.updated_at = now;
        Ok(())
    }

    pub fn settle_crypto(&mut self, order_id: &str, settlement_tx: &str, now: u64) -> Result<(), ModuleError> {
        require_non_empty(settlement_tx, "settlement_tx")?;
        let item = self
            .orders
            .get_mut(order_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Order '{order_id}' not found.")))?;
        if item.status != OnRampStatus::FiatReceived {
            return Err(ModuleError::InvalidInput("Fiat payment must be confirmed before settling.".into()));
        }
        item.settlement_tx = Some(settlement_tx.to_string());
        item.status = OnRampStatus::Settled;
        item.updated_at = now;
        Ok(())
    }

    pub fn cancel_order(&mut self, order_id: &str, now: u64) -> Result<(), ModuleError> {
        let item = self
            .orders
            .get_mut(order_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Order '{order_id}' not found.")))?;
        if item.status != OnRampStatus::AwaitingFiat {
            return Err(ModuleError::InvalidInput("Only awaiting orders can be cancelled.".into()));
        }
        item.status = OnRampStatus::Cancelled;
        item.updated_at = now;
        Ok(())
    }

    pub fn get_order(&self, order_id: &str) -> Option<&ManagedOnRampOrder> {
        self.orders.get(order_id)
    }
}

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const FIAT_ONRAMP_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "data", field_type: "json", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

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
    fn creates_onramp_order_with_fee() {
        let order = create_onramp_order("ord_1", "inr", 10_000, 100).unwrap();
        assert_eq!((order.fee, order.net_amount), (100, 9_900));
    }

    #[test]
    fn engine_runs_onramp_lifecycle() {
        let mut engine = FiatOnRampEngine::new();
        engine.open_order("o1", "u1", "inr", 10_000, 100, 10).unwrap();
        assert!(engine.settle_crypto("o1", "0xtx", 11).is_err());
        engine.confirm_payment("o1", "pay_123", 12).unwrap();
        assert!(engine.cancel_order("o1", 13).is_err());
        engine.settle_crypto("o1", "0xtx", 14).unwrap();
        assert_eq!(engine.get_order("o1").unwrap().status, OnRampStatus::Settled);
    }

    #[test]
    fn routes_storage_and_generates_sql_ddl() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "rec-1".into());
        row.insert("data".into(), "db-val".into());
        let (on_chain, local_db) = route_storage(FIAT_ONRAMP_SCHEMA, &row);
        assert!(on_chain.is_empty());
        assert!(sql_ddl("fiat_onramp", FIAT_ONRAMP_SCHEMA).contains("fiat_onramp"));
        assert!(!on_chain.contains_key("data"));
        assert_eq!(local_db.get("data").map(String::as_str), Some("db-val"));
    }
}
