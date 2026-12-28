use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "drug-serial-ledger",
    title: "Drug Serialization Ledger",
    raw_category: "Healthcare",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Track pharmaceutical unit-level serial numbers from manufacturer to patient dispensing with DAVA/CDSCO format support.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["DrugUnit", "DispenseEvent"];

pub const ACTIONS: &[&str] = &[
    "commission_unit",
    "transfer_unit",
    "dispense_unit",
    "recall_batch",
    "get_unit",
    "anchor_record",
];

/// Represents one verifiable record anchored by drug-serialization-ledger.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for drug-serialization-ledger.
pub fn anchor_record(
    record_id: &str,
    actor: &str,
    status: &str,
    content_hash: &str,
) -> Result<ModuleRecord, ModuleError> {
    require_non_empty(record_id, "record_id")?;
    require_non_empty(actor, "actor")?;
    require_non_empty(status, "status")?;
    require_non_empty(content_hash, "content_hash")?;
    Ok(ModuleRecord {
        record_id: record_id.to_string(),
        actor: actor.to_string(),
        status: status.to_string(),
        content_hash: content_hash.to_string(),
    })
}

/// Builds the Blueprint fragment contributed by drug-serialization-ledger.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DrugUnitStatus {
    InTransit,
    Dispensed,
    Recalled,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DrugUnit {
    pub serial_number: String,
    pub batch_id: String,
    pub manufacturer: String,
    pub current_custodian: String,
    pub expiry_epoch: u64,
    pub status: DrugUnitStatus,
    pub trail: Vec<String>,
}

/// Stateful pharmaceutical unit serialization ledger preventing counterfeit/recalled dispensing.
#[derive(Debug, Default)]
pub struct DrugSerializationEngine {
    units: BTreeMap<String, DrugUnit>,
}

impl DrugSerializationEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn commission_unit(
        &mut self,
        serial_number: &str,
        batch_id: &str,
        manufacturer: &str,
        expiry_epoch: u64,
    ) -> Result<DrugUnit, ModuleError> {
        require_non_empty(serial_number, "serial_number")?;
        require_non_empty(batch_id, "batch_id")?;
        require_non_empty(manufacturer, "manufacturer")?;
        if self.units.contains_key(serial_number) {
            return Err(ModuleError::AlreadyExists(format!("Serial '{serial_number}' already commissioned.")));
        }
        let unit = DrugUnit {
            serial_number: serial_number.to_string(),
            batch_id: batch_id.to_string(),
            manufacturer: manufacturer.to_string(),
            current_custodian: manufacturer.to_string(),
            expiry_epoch,
            status: DrugUnitStatus::InTransit,
            trail: vec![manufacturer.to_string()],
        };
        self.units.insert(serial_number.to_string(), unit.clone());
        Ok(unit)
    }

    pub fn transfer_unit(
        &mut self,
        serial_number: &str,
        from: &str,
        to: &str,
    ) -> Result<(), ModuleError> {
        require_non_empty(to, "to")?;
        let unit = self
            .units
            .get_mut(serial_number)
            .ok_or_else(|| ModuleError::NotFound(format!("Serial '{serial_number}' not found.")))?;
        if unit.status != DrugUnitStatus::InTransit {
            return Err(ModuleError::InvalidInput("Only in-transit units can be transferred.".into()));
        }
        if unit.current_custodian != from {
            return Err(ModuleError::Unauthorized("Caller is not the current custodian.".into()));
        }
        unit.current_custodian = to.to_string();
        unit.trail.push(to.to_string());
        Ok(())
    }

    pub fn dispense_unit(
        &mut self,
        serial_number: &str,
        pharmacy: &str,
        now: u64,
    ) -> Result<(), ModuleError> {
        let unit = self
            .units
            .get_mut(serial_number)
            .ok_or_else(|| ModuleError::NotFound(format!("Serial '{serial_number}' not found.")))?;
        if unit.status != DrugUnitStatus::InTransit {
            return Err(ModuleError::InvalidInput("Unit cannot be dispensed in its current state.".into()));
        }
        if unit.current_custodian != pharmacy {
            return Err(ModuleError::Unauthorized("Only the holding pharmacy can dispense.".into()));
        }
        if now > unit.expiry_epoch {
            return Err(ModuleError::InvalidInput("Unit is expired and cannot be dispensed.".into()));
        }
        unit.status = DrugUnitStatus::Dispensed;
        Ok(())
    }

    pub fn recall_batch(&mut self, batch_id: &str) -> usize {
        let mut count = 0usize;
        for unit in self.units.values_mut() {
            if unit.batch_id == batch_id && unit.status == DrugUnitStatus::InTransit {
                unit.status = DrugUnitStatus::Recalled;
                count += 1;
            }
        }
        count
    }

    pub fn get_unit(&self, serial_number: &str) -> Option<&DrugUnit> {
        self.units.get(serial_number)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment_and_anchors_record() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::SectorDapps);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
        assert!(frag.action_names.len() >= 2);

        let rec = anchor_record("rec_1", "actor_1", "active", "0xabc123").unwrap();
        assert_eq!(rec.record_id, "rec_1");
        assert!(anchor_record("", "actor_1", "active", "0xabc123").is_err());
    }

    #[test]
    fn engine_tracks_custody_dispense_and_batch_recall() {
        let mut engine = DrugSerializationEngine::new();
        engine.commission_unit("SN-1", "B1", "mfg", 500).unwrap();
        engine.commission_unit("SN-2", "B1", "mfg", 500).unwrap();
        engine.transfer_unit("SN-1", "mfg", "pharmacy").unwrap();
        engine.dispense_unit("SN-1", "pharmacy", 100).unwrap();
        assert!(engine.dispense_unit("SN-1", "pharmacy", 101).is_err());
        assert_eq!(engine.recall_batch("B1"), 1);
        assert_eq!(engine.get_unit("SN-2").unwrap().status, DrugUnitStatus::Recalled);
    }
}
