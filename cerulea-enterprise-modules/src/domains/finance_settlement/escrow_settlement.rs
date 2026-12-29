use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "escrow-settlement",
    title: "Escrow & Conditional Settlement",
    raw_category: "Finance & Settlement",
    domain: "finance_settlement",
    division: None,
    blurb: "Conditional holds, release rules, and dispute flows.",
    depends_on: &["fees", "stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Escrow Settlement"];
pub const ACTIONS: &[&str] = &["open", "release", "refund", "deal"];

pub const ESCROW_DEAL_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "deal_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "payer", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "payee", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "arbiter", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "amount", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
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
pub enum EscrowStatus { Funded, Released, Refunded }

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EscrowDeal {
    pub deal_id: String,
    pub payer: String,
    pub payee: String,
    pub arbiter: String,
    pub amount: u128,
    pub status: EscrowStatus,
}

/// Three-party escrow settlement engine supporting funding, release, and refund transitions.
pub struct EscrowSettlementEngine {
    deals: BTreeMap<String, EscrowDeal>,
}

impl EscrowSettlementEngine {
    pub fn new() -> Self {
        Self { deals: BTreeMap::new() }
    }

    pub fn open(&mut self, deal_id: &str, payer: &str, payee: &str, arbiter: &str, amount: u128) -> Result<(), EnterpriseError> {
        if deal_id.trim().is_empty() || payer == payee || amount == 0 {
            return Err(EnterpriseError::InvalidInput("invalid escrow parameters".into()));
        }
        if self.deals.contains_key(deal_id) {
            return Err(EnterpriseError::AlreadyExists(deal_id.into()));
        }
        self.deals.insert(deal_id.to_string(), EscrowDeal {
            deal_id: deal_id.to_string(),
            payer: payer.to_string(),
            payee: payee.to_string(),
            arbiter: arbiter.to_string(),
            amount,
            status: EscrowStatus::Funded,
        });
        Ok(())
    }

    pub fn release(&mut self, caller: &str, deal_id: &str) -> Result<u128, EnterpriseError> {
        let d = self.deals.get_mut(deal_id).ok_or_else(|| EnterpriseError::NotFound(deal_id.into()))?;
        if d.status != EscrowStatus::Funded {
            return Err(EnterpriseError::Restricted("deal is already finalized".into()));
        }
        if caller != d.payer && caller != d.arbiter {
            return Err(EnterpriseError::Unauthorized("only payer or arbiter can release".into()));
        }
        d.status = EscrowStatus::Released;
        Ok(d.amount)
    }

    pub fn refund(&mut self, caller: &str, deal_id: &str) -> Result<u128, EnterpriseError> {
        let d = self.deals.get_mut(deal_id).ok_or_else(|| EnterpriseError::NotFound(deal_id.into()))?;
        if d.status != EscrowStatus::Funded {
            return Err(EnterpriseError::Restricted("deal is already finalized".into()));
        }
        if caller != d.payee && caller != d.arbiter {
            return Err(EnterpriseError::Unauthorized("only payee or arbiter can refund".into()));
        }
        d.status = EscrowStatus::Refunded;
        Ok(d.amount)
    }

    pub fn deal(&self, deal_id: &str) -> Option<&EscrowDeal> { self.deals.get(deal_id) }
}

impl Default for EscrowSettlementEngine {
    fn default() -> Self { Self::new() }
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
    fn handles_escrow_release_and_blocks_double_settlement() {
        let mut eng = EscrowSettlementEngine::new();
        eng.open("d1", "buyer", "seller", "arbiter", 1_000).unwrap();
        assert!(matches!(eng.release("seller", "d1"), Err(EnterpriseError::Unauthorized(_))));
        assert_eq!(eng.release("buyer", "d1").unwrap(), 1_000);
        assert!(matches!(eng.refund("arbiter", "d1"), Err(EnterpriseError::Restricted(_))));
    }
}
