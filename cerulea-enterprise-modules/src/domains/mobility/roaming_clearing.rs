use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "roaming-clearing",
    title: "Roaming & Clearing",
    raw_category: "Mobility",
    domain: "mobility",
    division: None,
    blurb: "Multi-operator trip/session clearing & settlement.",
    depends_on: &["fees", "stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Roaming Clearing"];
pub const ACTIONS: &[&str] = &["settle", "balance_of"];

pub const ROAMING_CLEARING_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "operator_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "partner_operator", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "cdr_batch_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "net_amount", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: true },
    FieldSchema { name: "cdr_batch_uri", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

/// Proportional bps split clearing engine verifying shares sum to 10000 bps.
pub struct RoamingClearingEngine {
    splits_bps: BTreeMap<String, u16>,
    balances: BTreeMap<String, u128>,
}

impl RoamingClearingEngine {
    pub fn new(splits: &[(&str, u16)]) -> Result<Self, EnterpriseError> {
        let total: u32 = splits.iter().map(|(_, bps)| *bps as u32).sum();
        if splits.is_empty() || total != 10_000 {
            return Err(EnterpriseError::InvalidInput("split bps must sum to 10000".into()));
        }
        Ok(Self {
            splits_bps: splits.iter().map(|(k, v)| ((*k).to_string(), *v)).collect(),
            balances: BTreeMap::new(),
        })
    }

    pub fn settle(&mut self, gross_amount: u128) -> Result<(), EnterpriseError> {
        if gross_amount == 0 {
            return Err(EnterpriseError::InvalidInput("gross_amount must be positive".into()));
        }
        let mut distributed = 0u128;
        let entries: Vec<(String, u16)> = self.splits_bps.iter().map(|(k, v)| (k.clone(), *v)).collect();
        for (idx, (party, bps)) in entries.iter().enumerate() {
            let share = if idx + 1 == entries.len() {
                gross_amount.saturating_sub(distributed)
            } else {
                gross_amount.saturating_mul(*bps as u128) / 10_000
            };
            distributed += share;
            *self.balances.entry(party.clone()).or_insert(0) += share;
        }
        Ok(())
    }

    pub fn balance_of(&self, party: &str) -> u128 {
        *self.balances.get(party).unwrap_or(&0)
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
    fn clears_exact_bps_splits() {
        let mut eng = RoamingClearingEngine::new(&[("p1", 7_000), ("p2", 3_000)]).unwrap();
        eng.settle(1_000).unwrap();
        assert_eq!(eng.balance_of("p1"), 700);
        assert_eq!(eng.balance_of("p2"), 300);
    }
}
