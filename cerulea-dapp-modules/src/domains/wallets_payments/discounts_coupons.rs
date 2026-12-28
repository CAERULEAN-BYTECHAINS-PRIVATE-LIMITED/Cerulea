use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "discounts-coupons",
    title: "Discounts and Coupons",
    raw_category: "wallets-payments",
    domain: DappDomain::WalletsPayments,
    division: None,
    blurb: "Promo codes, limited time offers, and bundles.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub const ACTIONS: &[&str] = &[
    "create_coupon",
    "redeem_coupon",
    "deactivate_coupon",
    "get_coupon",
];

/// Builds the Blueprint fragment contributed by discounts-coupons.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

pub use super::handlers::apply_coupon_discount;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Coupon {
    pub code: String,
    pub percent_off: u8,
    pub max_total_uses: u32,
    pub max_per_user: u32,
    pub total_used: u32,
    pub expires_at: u64,
    pub active: bool,
    pub stackable: bool,
    pub min_order_amount: u128,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RedemptionReceipt {
    pub code: String,
    pub user_id: String,
    pub original_amount: u128,
    pub final_amount: u128,
    pub discount_amount: u128,
    pub redeemed_at: u64,
}

/// Stateful coupon and promo code engine enforcing expiry, per-user caps, and total caps.
#[derive(Debug, Default)]
pub struct CouponEngine {
    coupons: BTreeMap<String, Coupon>,
    user_redemptions: BTreeMap<(String, String), u32>,
}

impl CouponEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn create_coupon(&mut self, mut coupon: Coupon) -> Result<Coupon, ModuleError> {
        let code = coupon.code.trim().to_ascii_uppercase();
        if code.is_empty() {
            return Err(ModuleError::InvalidInput("Coupon code is required.".into()));
        }
        if coupon.percent_off == 0 || coupon.percent_off > 100 {
            return Err(ModuleError::InvalidInput("percent_off must be in 1..=100.".into()));
        }
        if self.coupons.contains_key(&code) {
            return Err(ModuleError::AlreadyExists(format!("Coupon '{code}' already exists.")));
        }
        coupon.code = code.clone();
        coupon.total_used = 0;
        self.coupons.insert(code, coupon.clone());
        Ok(coupon)
    }

    pub fn redeem_coupon(
        &mut self,
        code: &str,
        user_id: &str,
        order_amount: u128,
        now: u64,
    ) -> Result<RedemptionReceipt, ModuleError> {
        let code = code.trim().to_ascii_uppercase();
        let user_id = user_id.trim();
        if user_id.is_empty() {
            return Err(ModuleError::InvalidInput("user_id is required.".into()));
        }
        let coupon = self
            .coupons
            .get_mut(&code)
            .ok_or_else(|| ModuleError::NotFound(format!("Coupon '{code}' not found.")))?;
        if !coupon.active {
            return Err(ModuleError::InvalidInput("Coupon is inactive.".into()));
        }
        if coupon.expires_at > 0 && now > coupon.expires_at {
            return Err(ModuleError::InvalidInput("Coupon has expired.".into()));
        }
        if order_amount < coupon.min_order_amount {
            return Err(ModuleError::InvalidInput("Order amount is below coupon minimum.".into()));
        }
        if coupon.max_total_uses > 0 && coupon.total_used >= coupon.max_total_uses {
            return Err(ModuleError::InvalidInput("Coupon redemption limit reached.".into()));
        }
        let key = (code.clone(), user_id.to_string());
        let used_by_user = self.user_redemptions.get(&key).copied().unwrap_or(0);
        if coupon.max_per_user > 0 && used_by_user >= coupon.max_per_user {
            return Err(ModuleError::InvalidInput("Per-user redemption limit reached.".into()));
        }
        let final_amount = apply_coupon_discount(order_amount, coupon.percent_off)?;
        coupon.total_used += 1;
        self.user_redemptions.insert(key, used_by_user + 1);
        Ok(RedemptionReceipt {
            code,
            user_id: user_id.to_string(),
            original_amount: order_amount,
            final_amount,
            discount_amount: order_amount.saturating_sub(final_amount),
            redeemed_at: now,
        })
    }

    pub fn deactivate_coupon(&mut self, code: &str) -> Result<(), ModuleError> {
        let code = code.trim().to_ascii_uppercase();
        let coupon = self
            .coupons
            .get_mut(&code)
            .ok_or_else(|| ModuleError::NotFound(format!("Coupon '{code}' not found.")))?;
        coupon.active = false;
        Ok(())
    }

    pub fn get_coupon(&self, code: &str) -> Option<&Coupon> {
        self.coupons.get(&code.trim().to_ascii_uppercase())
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
    fn applies_valid_coupon_percentages() {
        assert_eq!(apply_coupon_discount(1_000, 15).unwrap(), 850);
        assert!(apply_coupon_discount(1_000, 101).is_err());
    }

    #[test]
    fn engine_enforces_caps_expiry_and_deactivation() {
        let mut engine = CouponEngine::new();
        engine
            .create_coupon(Coupon {
                code: "save20".into(),
                percent_off: 20,
                max_total_uses: 2,
                max_per_user: 1,
                total_used: 0,
                expires_at: 100,
                active: true,
                stackable: false,
                min_order_amount: 500,
            })
            .unwrap();
        let receipt = engine.redeem_coupon("SAVE20", "alice", 1_000, 50).unwrap();
        assert_eq!(receipt.final_amount, 800);
        assert!(engine.redeem_coupon("SAVE20", "alice", 1_000, 51).is_err());
        assert!(engine.redeem_coupon("SAVE20", "bob", 100, 52).is_err());
        assert!(engine.redeem_coupon("SAVE20", "bob", 1_000, 101).is_err());
        engine.redeem_coupon("SAVE20", "bob", 1_000, 60).unwrap();
        assert!(engine.redeem_coupon("SAVE20", "carol", 1_000, 61).is_err());
    }
}
