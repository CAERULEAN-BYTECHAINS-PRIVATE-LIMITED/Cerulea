use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "carbon-credits-registry",
    title: "Carbon Credits MRV & Registry",
    raw_category: "Energy & Environment",
    domain: "energy_environment",
    division: None,
    blurb: "Credits with MRV attestations and retirement tracking.",
    depends_on: &["stf"],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];
pub const ACTIONS: &[&str] = &["available", "issue", "transfer", "retire", "batch"];

pub const CREDIT_BATCH_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "batch_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "vintage_year", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "owner", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "issued_units", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "retired_units", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "evidence_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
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
pub struct CreditBatch {
    pub batch_id: String,
    pub vintage_year: u16,
    pub owner: String,
    pub issued_units: u128,
    pub retired_units: u128,
    pub evidence_hash: String,
}

impl CreditBatch {
    pub fn available(&self) -> u128 {
        self.issued_units.saturating_sub(self.retired_units)
    }
}

/// Registry managing issuance, transfer, and permanent retirement of verified credit batches.
pub struct CarbonCreditsRegistry {
    registrar: String,
    batches: BTreeMap<String, CreditBatch>,
    retirements: Vec<(String, String, u128, u64)>,
}

impl CarbonCreditsRegistry {
    pub fn new(registrar: &str) -> Result<Self, EnterpriseError> {
        if registrar.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("registrar is required".into()));
        }
        Ok(Self {
            registrar: registrar.to_string(),
            batches: BTreeMap::new(),
            retirements: Vec::new(),
        })
    }

    pub fn issue(
        &mut self,
        caller: &str,
        batch_id: &str,
        owner: &str,
        vintage_year: u16,
        units: u128,
        evidence_hash: &str,
    ) -> Result<(), EnterpriseError> {
        if caller != self.registrar {
            return Err(EnterpriseError::Unauthorized("only registrar can issue batches".into()));
        }
        if batch_id.trim().is_empty() || owner.trim().is_empty() || evidence_hash.trim().is_empty() || units == 0 {
            return Err(EnterpriseError::InvalidInput("invalid batch fields".into()));
        }
        if self.batches.contains_key(batch_id) {
            return Err(EnterpriseError::AlreadyExists(batch_id.into()));
        }
        self.batches.insert(batch_id.to_string(), CreditBatch {
            batch_id: batch_id.to_string(),
            vintage_year,
            owner: owner.to_string(),
            issued_units: units,
            retired_units: 0,
            evidence_hash: evidence_hash.to_string(),
        });
        Ok(())
    }

    pub fn transfer(&mut self, caller: &str, batch_id: &str, to: &str) -> Result<(), EnterpriseError> {
        let batch = self.batches.get_mut(batch_id).ok_or_else(|| EnterpriseError::NotFound(batch_id.into()))?;
        if batch.owner != caller {
            return Err(EnterpriseError::Unauthorized("only batch owner can transfer".into()));
        }
        if to.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("recipient is required".into()));
        }
        batch.owner = to.to_string();
        Ok(())
    }

    pub fn retire(&mut self, caller: &str, batch_id: &str, units: u128, now: u64) -> Result<u128, EnterpriseError> {
        let batch = self.batches.get_mut(batch_id).ok_or_else(|| EnterpriseError::NotFound(batch_id.into()))?;
        if batch.owner != caller {
            return Err(EnterpriseError::Unauthorized("only batch owner can retire".into()));
        }
        if units == 0 || units > batch.available() {
            return Err(EnterpriseError::InsufficientFunds { available: batch.available() as i128, required: units as i128 });
        }
        batch.retired_units += units;
        self.retirements.push((batch_id.to_string(), caller.to_string(), units, now));
        Ok(batch.available())
    }

    pub fn batch(&self, batch_id: &str) -> Option<&CreditBatch> {
        self.batches.get(batch_id)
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
    fn issues_transfers_and_retires_credit_batches() {
        let mut reg = CarbonCreditsRegistry::new("registrar").unwrap();
        reg.issue("registrar", "b1", "org_a", 2026, 1_000, "0xev1").unwrap();
        reg.transfer("org_a", "b1", "org_b").unwrap();
        assert_eq!(reg.retire("org_b", "b1", 400, 100).unwrap(), 600);
        assert!(matches!(reg.retire("org_b", "b1", 700, 101), Err(EnterpriseError::InsufficientFunds { .. })));
    }
}
