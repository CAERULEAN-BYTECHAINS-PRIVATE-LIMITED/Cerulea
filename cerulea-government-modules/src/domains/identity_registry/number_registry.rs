use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec};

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

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

use crate::types::GovError;

/// National telecom/identifier number allocation registry preventing collisions.
#[derive(Debug, Default)]
pub struct NumberAllocationRegistry {
    allocations: BTreeMap<String, String>,
}

impl NumberAllocationRegistry {
    pub fn allocate(&mut self, number: &str, operator: &str) -> Result<(), GovError> {
        if number.trim().is_empty() || operator.trim().is_empty() { return Err(GovError::InvalidInput("number and operator required.".into())); }
        if self.allocations.contains_key(number) { return Err(GovError::AlreadyExists("Number already allocated.".into())); }
        self.allocations.insert(number.to_string(), operator.to_string());
        Ok(())
    }

    pub fn port(&mut self, number: &str, from_op: &str, to_op: &str) -> Result<(), GovError> {
        let holder = self.allocations.get_mut(number).ok_or_else(|| GovError::NotFound("Number not allocated.".into()))?;
        if holder != from_op { return Err(GovError::Unauthorized("Current operator mismatch.".into())); }
        *holder = to_op.to_string();
        Ok(())
    }

    pub fn holder(&self, number: &str) -> Option<&str> { self.allocations.get(number).map(|s| s.as_str()) }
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
    fn allocates_and_ports_numbers_without_collision() {
        let mut nr = NumberAllocationRegistry::default();
        nr.allocate("+919000000001", "op_a").unwrap();
        assert!(nr.allocate("+919000000001", "op_b").is_err());
        nr.port("+919000000001", "op_a", "op_b").unwrap();
        assert_eq!(nr.holder("+919000000001"), Some("op_b"));
    }
}
