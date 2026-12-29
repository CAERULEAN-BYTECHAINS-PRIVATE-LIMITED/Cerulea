use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "microgrid-settlement",
    title: "Microgrid Settlement",
    raw_category: "Energy & Environment",
    domain: "energy_environment",
    division: None,
    blurb: "Clearing and settlement for local energy markets.",
    depends_on: &["fees", "stf"],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];
pub const ACTIONS: &[&str] = &["open_batch", "record_obligation", "finalize_batch", "balance_of"];

pub const SETTLEMENT_BATCH_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "batch_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "total_gross", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "finalized", field_type: "boolean", storage: FieldStorage::Database, required: true, unique: false, private: false },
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
pub struct SettlementBatch {
    pub batch_id: String,
    pub total_gross: u128,
    pub net_positions: BTreeMap<String, i128>,
    pub finalized: bool,
}

/// Netting and settlement engine maintaining zero-sum bilateral obligations per batch.
pub struct MicrogridSettlementEngine {
    operator: String,
    balances: BTreeMap<String, i128>,
    batches: BTreeMap<String, SettlementBatch>,
    next_seq: u64,
}

impl MicrogridSettlementEngine {
    pub fn new(operator: &str) -> Result<Self, EnterpriseError> {
        if operator.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("operator is required".into()));
        }
        Ok(Self { operator: operator.to_string(), balances: BTreeMap::new(), batches: BTreeMap::new(), next_seq: 1 })
    }

    pub fn open_batch(&mut self, caller: &str) -> Result<String, EnterpriseError> {
        if caller != self.operator {
            return Err(EnterpriseError::Unauthorized("only operator can open batch".into()));
        }
        let id = format!("stl_{:06}", self.next_seq);
        self.next_seq += 1;
        self.batches.insert(id.clone(), SettlementBatch {
            batch_id: id.clone(),
            total_gross: 0,
            net_positions: BTreeMap::new(),
            finalized: false,
        });
        Ok(id)
    }

    pub fn record_obligation(&mut self, caller: &str, batch_id: &str, payer: &str, payee: &str, amount: u128) -> Result<(), EnterpriseError> {
        if caller != self.operator {
            return Err(EnterpriseError::Unauthorized("only operator can record obligations".into()));
        }
        if payer == payee || amount == 0 {
            return Err(EnterpriseError::InvalidInput("distinct parties and positive amount required".into()));
        }
        let batch = self.batches.get_mut(batch_id).ok_or_else(|| EnterpriseError::NotFound(batch_id.into()))?;
        if batch.finalized {
            return Err(EnterpriseError::Restricted("batch already finalized".into()));
        }
        let amt = i128::try_from(amount).map_err(|_| EnterpriseError::Overflow("amount exceeds i128".into()))?;
        *batch.net_positions.entry(payer.to_string()).or_insert(0) -= amt;
        *batch.net_positions.entry(payee.to_string()).or_insert(0) += amt;
        batch.total_gross = batch.total_gross.saturating_add(amount);
        Ok(())
    }

    pub fn finalize_batch(&mut self, caller: &str, batch_id: &str) -> Result<(), EnterpriseError> {
        if caller != self.operator {
            return Err(EnterpriseError::Unauthorized("only operator can finalize batch".into()));
        }
        let batch = self.batches.get_mut(batch_id).ok_or_else(|| EnterpriseError::NotFound(batch_id.into()))?;
        if batch.finalized {
            return Err(EnterpriseError::AlreadyExists("batch already finalized".into()));
        }
        let sum: i128 = batch.net_positions.values().sum();
        if sum != 0 {
            return Err(EnterpriseError::ImbalancedJournal { debits: batch.total_gross, credits: 0 });
        }
        for (party, delta) in &batch.net_positions {
            *self.balances.entry(party.clone()).or_insert(0) += delta;
        }
        batch.finalized = true;
        Ok(())
    }

    pub fn balance_of(&self, party: &str) -> i128 {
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
    fn nets_zero_sum_obligations_and_finalizes() {
        let mut eng = MicrogridSettlementEngine::new("op").unwrap();
        let b = eng.open_batch("op").unwrap();
        eng.record_obligation("op", &b, "a", "b", 100).unwrap();
        eng.record_obligation("op", &b, "b", "c", 60).unwrap();
        eng.finalize_batch("op", &b).unwrap();
        assert_eq!(eng.balance_of("a"), -100);
        assert_eq!(eng.balance_of("b"), 40);
        assert_eq!(eng.balance_of("c"), 60);
    }
}
