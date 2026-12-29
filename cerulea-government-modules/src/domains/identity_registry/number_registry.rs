use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, GovError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "number-registry",
    title: "Number Allocation Registry",
    raw_category: "Identity & Registry",
    domain: "identity_registry",
    division: Some("govt"),
    blurb: "Phone/ID number allocation and transfers.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Number Registry"];
pub const ACTIONS: &[&str] = &["allocate_number", "port_number", "release_number", "lookup_holder"];

pub const NUMBER_ALLOCATION_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "number", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "operator", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "port_count", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "subscriber_name", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
    FieldSchema { name: "kyc_ref", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

/// National telecom/identifier number allocation registry preventing collisions.
#[derive(Debug, Default)]
pub struct NumberAllocationRegistry {
    allocations: BTreeMap<String, String>,
    port_counts: BTreeMap<String, u32>,
}

impl NumberAllocationRegistry {
    pub fn allocate(&mut self, number: &str, operator: &str) -> Result<(), GovError> {
        if number.trim().is_empty() || operator.trim().is_empty() {
            return Err(GovError::InvalidInput("number and operator required.".into()));
        }
        if self.allocations.contains_key(number) {
            return Err(GovError::AlreadyExists("Number already allocated.".into()));
        }
        self.allocations.insert(number.to_string(), operator.to_string());
        self.port_counts.entry(number.to_string()).or_insert(0);
        Ok(())
    }

    pub fn port(&mut self, number: &str, from_op: &str, to_op: &str) -> Result<(), GovError> {
        if to_op.trim().is_empty() {
            return Err(GovError::InvalidInput("target operator required.".into()));
        }
        let holder = self.allocations.get_mut(number).ok_or_else(|| GovError::NotFound("Number not allocated.".into()))?;
        if holder != from_op {
            return Err(GovError::Unauthorized("Current operator mismatch.".into()));
        }
        *holder = to_op.to_string();
        *self.port_counts.entry(number.to_string()).or_insert(0) += 1;
        Ok(())
    }

    pub fn release(&mut self, number: &str, operator: &str) -> Result<(), GovError> {
        let holder = self.allocations.get(number).ok_or_else(|| GovError::NotFound("Number not allocated.".into()))?;
        if holder != operator {
            return Err(GovError::Unauthorized("Current operator mismatch.".into()));
        }
        self.allocations.remove(number);
        Ok(())
    }

    pub fn holder(&self, number: &str) -> Option<&str> {
        self.allocations.get(number).map(|s| s.as_str())
    }

    pub fn port_count(&self, number: &str) -> u32 {
        self.port_counts.get(number).copied().unwrap_or(0)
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
    fn allocates_ports_and_releases_numbers() {
        let mut nr = NumberAllocationRegistry::default();
        nr.allocate("+919000000001", "op_a").unwrap();
        assert!(nr.allocate("+919000000001", "op_b").is_err());
        nr.port("+919000000001", "op_a", "op_b").unwrap();
        assert_eq!(nr.holder("+919000000001"), Some("op_b"));
        assert_eq!(nr.port_count("+919000000001"), 1);
        assert!(nr.release("+919000000001", "op_a").is_err());
        nr.release("+919000000001", "op_b").unwrap();
        assert_eq!(nr.holder("+919000000001"), None);
    }

    #[test]
    fn keeps_subscriber_name_in_db_and_number_on_chain() {
        let mut values = BTreeMap::new();
        values.insert("number".into(), "+919000000001".into());
        values.insert("subscriber_name".into(), "Ravi Kumar".into());
        let (on_chain, db) = route_storage(NUMBER_ALLOCATION_SCHEMA, &values);
        assert_eq!(on_chain.get("number").map(String::as_str), Some("+919000000001"));
        assert!(!on_chain.contains_key("subscriber_name"));
        assert_eq!(db.get("number").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert_eq!(db.get("subscriber_name").map(String::as_str), Some("Ravi Kumar"));
    }
}
