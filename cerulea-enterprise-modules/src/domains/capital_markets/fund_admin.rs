use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "fund-admin",
    title: "Fund Administration",
    raw_category: "Capital Markets",
    domain: "capital_markets",
    division: Some("enterprise"),
    blurb: "NAV calc, subscriptions/redemptions, investor registry.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Fund Admin"];
pub const ACTIONS: &[&str] = &["fund_code", "approve_investor", "update_valuations", "net_assets", "nav_per_share", "submit_subscription", "submit_redemption", "settle_order", "shares_of", "total_shares"];

pub const FUND_ORDER_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "order_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "investor_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "kind", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "amount", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "shares_settled", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "settled_nav_cents", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "submitted_at", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OrderKind {
    Subscription,
    Redemption,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OrderStatus {
    Pending,
    Settled,
    Rejected,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FundOrder {
    pub order_id: String,
    pub investor_id: String,
    pub kind: OrderKind,
    pub amount: u128,
    pub shares_settled: u128,
    pub settled_nav_cents: Option<u128>,
    pub status: OrderStatus,
    pub submitted_at: u64,
}

/// Fund administration engine handling investor registry, NAV computation (assets - liabilities / shares),
/// subscriptions, and redemptions with minimum investment and share accounting.
pub struct FundAdminEngine {
    administrator: String,
    fund_code: String,
    min_subscription: u128,
    eligible_investors: BTreeSet<String>,
    shares: BTreeMap<String, u128>,
    total_shares: u128,
    gross_assets: u128,
    liabilities: u128,
    nav_scale: u128,
    orders: BTreeMap<String, FundOrder>,
    next_seq: u64,
}

impl FundAdminEngine {
    pub fn new(administrator: &str, fund_code: &str, min_subscription: u128) -> Result<Self, EnterpriseError> {
        if administrator.trim().is_empty() || fund_code.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("administrator and fund_code required".into()));
        }
        Ok(Self {
            administrator: administrator.to_string(),
            fund_code: fund_code.to_string(),
            min_subscription,
            eligible_investors: BTreeSet::new(),
            shares: BTreeMap::new(),
            total_shares: 0,
            gross_assets: 0,
            liabilities: 0,
            nav_scale: 100, // NAV expressed in cents per share (initial $1.00 = 100)
            orders: BTreeMap::new(),
            next_seq: 1,
        })
    }

    pub fn fund_code(&self) -> &str {
        &self.fund_code
    }

    pub fn approve_investor(&mut self, caller: &str, investor_id: &str) -> Result<(), EnterpriseError> {
        if caller != self.administrator {
            return Err(EnterpriseError::Unauthorized("only administrator can approve investors".into()));
        }
        if investor_id.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("investor_id is required".into()));
        }
        self.eligible_investors.insert(investor_id.to_string());
        Ok(())
    }

    pub fn update_valuations(
        &mut self,
        caller: &str,
        gross_assets: u128,
        liabilities: u128,
    ) -> Result<u128, EnterpriseError> {
        if caller != self.administrator {
            return Err(EnterpriseError::Unauthorized("only administrator can strike NAV".into()));
        }
        if liabilities > gross_assets {
            return Err(EnterpriseError::InvalidInput("liabilities cannot exceed gross assets".into()));
        }
        self.gross_assets = gross_assets;
        self.liabilities = liabilities;
        Ok(self.nav_per_share())
    }

    pub fn net_assets(&self) -> u128 {
        self.gross_assets.saturating_sub(self.liabilities)
    }

    /// Returns NAV per share scaled by `nav_scale` (100 = $1.00).
    pub fn nav_per_share(&self) -> u128 {
        if self.total_shares == 0 {
            return self.nav_scale;
        }
        self.net_assets()
            .saturating_mul(self.nav_scale)
            / self.total_shares
    }

    pub fn submit_subscription(
        &mut self,
        investor_id: &str,
        cash_amount: u128,
        now: u64,
    ) -> Result<FundOrder, EnterpriseError> {
        if !self.eligible_investors.contains(investor_id) {
            return Err(EnterpriseError::Restricted("investor is not approved".into()));
        }
        if cash_amount < self.min_subscription || cash_amount == 0 {
            return Err(EnterpriseError::InvalidInput(format!(
                "subscription below minimum {}",
                self.min_subscription
            )));
        }
        let id = format!("ord_{:06}", self.next_seq);
        self.next_seq += 1;
        let order = FundOrder {
            order_id: id.clone(),
            investor_id: investor_id.to_string(),
            kind: OrderKind::Subscription,
            amount: cash_amount,
            shares_settled: 0,
            settled_nav_cents: None,
            status: OrderStatus::Pending,
            submitted_at: now,
        };
        self.orders.insert(id, order.clone());
        Ok(order)
    }

    pub fn submit_redemption(
        &mut self,
        investor_id: &str,
        share_amount: u128,
        now: u64,
    ) -> Result<FundOrder, EnterpriseError> {
        if !self.eligible_investors.contains(investor_id) {
            return Err(EnterpriseError::Restricted("investor is not approved".into()));
        }
        let held = *self.shares.get(investor_id).unwrap_or(&0);
        if share_amount == 0 || share_amount > held {
            return Err(EnterpriseError::InsufficientFunds {
                available: held as i128,
                required: share_amount as i128,
            });
        }
        let id = format!("ord_{:06}", self.next_seq);
        self.next_seq += 1;
        let order = FundOrder {
            order_id: id.clone(),
            investor_id: investor_id.to_string(),
            kind: OrderKind::Redemption,
            amount: share_amount,
            shares_settled: 0,
            settled_nav_cents: None,
            status: OrderStatus::Pending,
            submitted_at: now,
        };
        self.orders.insert(id, order.clone());
        Ok(order)
    }

    pub fn settle_order(&mut self, caller: &str, order_id: &str) -> Result<FundOrder, EnterpriseError> {
        if caller != self.administrator {
            return Err(EnterpriseError::Unauthorized("only administrator can settle orders".into()));
        }
        let nav = self.nav_per_share();
        if nav == 0 {
            return Err(EnterpriseError::InvalidInput("cannot settle at zero NAV".into()));
        }
        let order = self
            .orders
            .get_mut(order_id)
            .ok_or_else(|| EnterpriseError::NotFound(order_id.into()))?;
        if order.status != OrderStatus::Pending {
            return Err(EnterpriseError::Restricted("order is not pending".into()));
        }
        match order.kind {
            OrderKind::Subscription => {
                let issued_shares = order.amount.saturating_mul(self.nav_scale) / nav;
                *self.shares.entry(order.investor_id.clone()).or_insert(0) += issued_shares;
                self.total_shares += issued_shares;
                self.gross_assets += order.amount;
                order.shares_settled = issued_shares;
            }
            OrderKind::Redemption => {
                let held = *self.shares.get(&order.investor_id).unwrap_or(&0);
                if order.amount > held {
                    order.status = OrderStatus::Rejected;
                    return Err(EnterpriseError::InsufficientFunds {
                        available: held as i128,
                        required: order.amount as i128,
                    });
                }
                let payout = order.amount.saturating_mul(nav) / self.nav_scale;
                self.shares.insert(order.investor_id.clone(), held - order.amount);
                self.total_shares -= order.amount;
                self.gross_assets = self.gross_assets.saturating_sub(payout);
                order.shares_settled = order.amount;
            }
        }
        order.settled_nav_cents = Some(nav);
        order.status = OrderStatus::Settled;
        Ok(order.clone())
    }

    pub fn shares_of(&self, investor_id: &str) -> u128 {
        *self.shares.get(investor_id).unwrap_or(&0)
    }

    pub fn total_shares(&self) -> u128 {
        self.total_shares
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn nav_subscription_and_redemption_lifecycle_works() {
        let mut fund = FundAdminEngine::new("fund_ops", "CRF-1", 1_000).unwrap();
        assert_eq!(fund.nav_per_share(), 100);

        fund.approve_investor("fund_ops", "lp_a").unwrap();
        fund.approve_investor("fund_ops", "lp_b").unwrap();

        // LP A subscribes 10,000 at $1.00 NAV -> 10,000 shares
        let s1 = fund.submit_subscription("lp_a", 10_000, 10).unwrap();
        let settled_s1 = fund.settle_order("fund_ops", &s1.order_id).unwrap();
        assert_eq!(settled_s1.shares_settled, 10_000);
        assert_eq!(fund.total_shares(), 10_000);

        // Fund appreciates to 15,000 assets with 0 liabilities -> NAV = $1.50 (150)
        assert_eq!(fund.update_valuations("fund_ops", 15_000, 0).unwrap(), 150);

        // LP B subscribes 3,000 at $1.50 NAV -> 2,000 shares
        let s2 = fund.submit_subscription("lp_b", 3_000, 20).unwrap();
        let settled_s2 = fund.settle_order("fund_ops", &s2.order_id).unwrap();
        assert_eq!(settled_s2.shares_settled, 2_000);
        assert_eq!(fund.total_shares(), 12_000);
        assert_eq!(fund.net_assets(), 18_000);

        // LP A redeems 4,000 shares at $1.50 NAV -> 6,000 payout, 12,000 assets left
        let r1 = fund.submit_redemption("lp_a", 4_000, 30).unwrap();
        let settled_r1 = fund.settle_order("fund_ops", &r1.order_id).unwrap();
        assert_eq!(settled_r1.status, OrderStatus::Settled);
        assert_eq!(fund.shares_of("lp_a"), 6_000);
        assert_eq!(fund.net_assets(), 12_000);
        assert_eq!(fund.nav_per_share(), 150);
    }
}
