use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "loyalty-ledger",
    title: "Loyalty & Rewards Ledger",
    raw_category: "Commerce & Loyalty",
    domain: "commerce_loyalty",
    division: None,
    blurb: "Coalition-ready earn/burn with transfers and expiries.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Loyalty Ledger"];
pub const ACTIONS: &[&str] = &["register_partner", "set_member_frozen", "earn", "available_balance", "sweep_expired", "burn_redeem", "transfer", "liability_outstanding", "event_count"];

pub const POINT_LOT_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "lot_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "issuer_partner", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "amount", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "issued_at", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "expires_at", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PointLot {
    pub lot_id: String,
    pub issuer_partner: String,
    pub amount: u128,
    pub issued_at: u64,
    pub expires_at: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CoalitionPartner {
    pub partner_id: String,
    pub can_earn: bool,
    pub can_redeem: bool,
    pub active: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LoyaltyEvent {
    pub kind: String,
    pub partner_or_from: String,
    pub member: String,
    pub amount: u128,
    pub timestamp: u64,
}

/// Coalition loyalty ledger using FIFO expiring point lots:
/// earliest-expiring points are always burned or transferred first.
pub struct LoyaltyLedgerEngine {
    admin: String,
    partners: BTreeMap<String, CoalitionPartner>,
    member_lots: BTreeMap<String, Vec<PointLot>>,
    frozen_members: BTreeSet<String>,
    total_issued: u128,
    total_burned: u128,
    total_expired: u128,
    events: Vec<LoyaltyEvent>,
    next_lot_seq: u64,
}

impl LoyaltyLedgerEngine {
    pub fn new(admin: &str) -> Result<Self, EnterpriseError> {
        if admin.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("admin is required".into()));
        }
        Ok(Self {
            admin: admin.to_string(),
            partners: BTreeMap::new(),
            member_lots: BTreeMap::new(),
            frozen_members: BTreeSet::new(),
            total_issued: 0,
            total_burned: 0,
            total_expired: 0,
            events: Vec::new(),
            next_lot_seq: 1,
        })
    }

    pub fn register_partner(
        &mut self,
        caller: &str,
        partner_id: &str,
        can_earn: bool,
        can_redeem: bool,
    ) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can register coalition partners".into()));
        }
        if partner_id.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("partner_id is required".into()));
        }
        self.partners.insert(
            partner_id.to_string(),
            CoalitionPartner {
                partner_id: partner_id.to_string(),
                can_earn,
                can_redeem,
                active: true,
            },
        );
        Ok(())
    }

    pub fn set_member_frozen(
        &mut self,
        caller: &str,
        member_id: &str,
        frozen: bool,
    ) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can freeze members".into()));
        }
        if frozen {
            self.frozen_members.insert(member_id.to_string());
        } else {
            self.frozen_members.remove(member_id);
        }
        Ok(())
    }

    pub fn earn(
        &mut self,
        partner_id: &str,
        member_id: &str,
        amount: u128,
        now: u64,
        expires_at: u64,
    ) -> Result<PointLot, EnterpriseError> {
        let partner = self
            .partners
            .get(partner_id)
            .ok_or_else(|| EnterpriseError::Unauthorized("unknown partner".into()))?;
        if !partner.active || !partner.can_earn {
            return Err(EnterpriseError::Unauthorized("partner cannot issue loyalty points".into()));
        }
        if self.frozen_members.contains(member_id) {
            return Err(EnterpriseError::Frozen(member_id.into()));
        }
        if member_id.trim().is_empty() || amount == 0 {
            return Err(EnterpriseError::InvalidInput("member_id and positive amount required".into()));
        }
        if expires_at <= now {
            return Err(EnterpriseError::InvalidInput("expires_at must be in the future".into()));
        }

        let lot = PointLot {
            lot_id: format!("lot_{:06}", self.next_lot_seq),
            issuer_partner: partner_id.to_string(),
            amount,
            issued_at: now,
            expires_at,
        };
        self.next_lot_seq += 1;
        let lots = self.member_lots.entry(member_id.to_string()).or_default();
        lots.push(lot.clone());
        lots.sort_by_key(|l| (l.expires_at, l.issued_at));
        self.total_issued = self.total_issued.saturating_add(amount);
        self.events.push(LoyaltyEvent {
            kind: "earn".into(),
            partner_or_from: partner_id.to_string(),
            member: member_id.to_string(),
            amount,
            timestamp: now,
        });
        Ok(lot)
    }

    pub fn available_balance(&self, member_id: &str, now: u64) -> u128 {
        self.member_lots
            .get(member_id)
            .map(|lots| lots.iter().filter(|l| l.expires_at > now).map(|l| l.amount).sum())
            .unwrap_or(0)
    }

    pub fn sweep_expired(&mut self, member_id: &str, now: u64) -> u128 {
        let Some(lots) = self.member_lots.get_mut(member_id) else {
            return 0;
        };
        let mut expired = 0u128;
        lots.retain(|l| {
            if l.expires_at <= now {
                expired = expired.saturating_add(l.amount);
                false
            } else {
                true
            }
        });
        self.total_expired = self.total_expired.saturating_add(expired);
        expired
    }

    /// Consumes `amount` points using earliest-expiring lots first (FIFO expiry).
    fn consume_fifo(&mut self, member_id: &str, amount: u128, now: u64) -> Result<Vec<PointLot>, EnterpriseError> {
        self.sweep_expired(member_id, now);
        let avail = self.available_balance(member_id, now);
        if avail < amount {
            return Err(EnterpriseError::InsufficientFunds {
                available: avail as i128,
                required: amount as i128,
            });
        }
        let lots = self.member_lots.get_mut(member_id).unwrap();
        let mut remaining = amount;
        let mut taken = Vec::new();
        let mut keep = Vec::new();

        for mut lot in lots.drain(..) {
            if remaining == 0 {
                keep.push(lot);
                continue;
            }
            if lot.amount <= remaining {
                remaining -= lot.amount;
                taken.push(lot);
            } else {
                taken.push(PointLot {
                    lot_id: format!("{}_p", lot.lot_id),
                    issuer_partner: lot.issuer_partner.clone(),
                    amount: remaining,
                    issued_at: lot.issued_at,
                    expires_at: lot.expires_at,
                });
                lot.amount -= remaining;
                remaining = 0;
                keep.push(lot);
            }
        }
        *lots = keep;
        Ok(taken)
    }

    pub fn burn_redeem(
        &mut self,
        partner_id: &str,
        member_id: &str,
        amount: u128,
        now: u64,
    ) -> Result<(), EnterpriseError> {
        let partner = self
            .partners
            .get(partner_id)
            .ok_or_else(|| EnterpriseError::Unauthorized("unknown partner".into()))?;
        if !partner.active || !partner.can_redeem {
            return Err(EnterpriseError::Unauthorized("partner cannot redeem loyalty points".into()));
        }
        if self.frozen_members.contains(member_id) {
            return Err(EnterpriseError::Frozen(member_id.into()));
        }
        if amount == 0 {
            return Err(EnterpriseError::InvalidInput("amount must be positive".into()));
        }
        self.consume_fifo(member_id, amount, now)?;
        self.total_burned = self.total_burned.saturating_add(amount);
        self.events.push(LoyaltyEvent {
            kind: "burn".into(),
            partner_or_from: partner_id.to_string(),
            member: member_id.to_string(),
            amount,
            timestamp: now,
        });
        Ok(())
    }

    pub fn transfer(
        &mut self,
        from: &str,
        to: &str,
        amount: u128,
        now: u64,
    ) -> Result<(), EnterpriseError> {
        if from == to {
            return Err(EnterpriseError::InvalidInput("sender and receiver must differ".into()));
        }
        if amount == 0 || to.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("positive amount and receiver required".into()));
        }
        if self.frozen_members.contains(from) {
            return Err(EnterpriseError::Frozen(from.into()));
        }
        if self.frozen_members.contains(to) {
            return Err(EnterpriseError::Frozen(to.into()));
        }
        let moved_lots = self.consume_fifo(from, amount, now)?;
        let dst = self.member_lots.entry(to.to_string()).or_default();
        dst.extend(moved_lots);
        dst.sort_by_key(|l| (l.expires_at, l.issued_at));
        self.events.push(LoyaltyEvent {
            kind: "transfer".into(),
            partner_or_from: from.to_string(),
            member: to.to_string(),
            amount,
            timestamp: now,
        });
        Ok(())
    }

    pub fn liability_outstanding(&self) -> u128 {
        self.total_issued
            .saturating_sub(self.total_burned)
            .saturating_sub(self.total_expired)
    }

    pub fn event_count(&self) -> usize {
        self.events.len()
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
    fn earns_transfers_burns_fifo_and_sweeps_expired_lots() {
        let mut ledger = LoyaltyLedgerEngine::new("coalition_admin").unwrap();
        ledger.register_partner("coalition_admin", "airline", true, true).unwrap();
        ledger.register_partner("coalition_admin", "cafe", false, true).unwrap();

        // Later-expiring lot added first, earlier-expiring second
        ledger.earn("airline", "alice", 300, 10, 500).unwrap();
        ledger.earn("airline", "alice", 200, 11, 200).unwrap();
        assert_eq!(ledger.available_balance("alice", 50), 500);

        // Cafe can redeem but cannot earn
        assert!(matches!(
            ledger.earn("cafe", "alice", 50, 50, 500),
            Err(EnterpriseError::Unauthorized(_))
        ));

        // Transfer 250 consumes all 200 (exp 200) + 50 (exp 500)
        ledger.transfer("alice", "bob", 250, 50).unwrap();
        assert_eq!(ledger.available_balance("alice", 50), 250);
        assert_eq!(ledger.available_balance("bob", 50), 250);

        // At t=200, bob's 200 lot expires, leaving 50 (exp 500)
        assert_eq!(ledger.sweep_expired("bob", 200), 200);
        assert_eq!(ledger.available_balance("bob", 200), 50);

        ledger.burn_redeem("cafe", "alice", 100, 210).unwrap();
        assert_eq!(ledger.available_balance("alice", 210), 150);
        assert_eq!(ledger.liability_outstanding(), 200);
    }
}
