use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "node-permissioning",
    title: "Node Permissioning",
    raw_category: "networking-security",
    domain: "networking_security",
    division: None,
    blurb: "Allowlist nodes that can join and exchange traffic.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

/// Admin-governed allowlist registry supporting membership admission, revocation, and lookup.
pub struct NodePermissioningEngine {
    admin: String,
    allowed: BTreeSet<String>,
    metadata: BTreeMap<String, String>,
}

impl NodePermissioningEngine {
    pub fn new(admin: &str) -> Result<Self, EnterpriseError> {
        if admin.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("admin is required".into()));
        }
        Ok(Self { admin: admin.to_string(), allowed: BTreeSet::new(), metadata: BTreeMap::new() })
    }

    pub fn admit(&mut self, caller: &str, entry_id: &str, meta: &str) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can admit entries".into()));
        }
        if entry_id.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("entry_id is required".into()));
        }
        self.allowed.insert(entry_id.to_string());
        self.metadata.insert(entry_id.to_string(), meta.to_string());
        Ok(())
    }

    pub fn revoke(&mut self, caller: &str, entry_id: &str) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can revoke entries".into()));
        }
        if !self.allowed.remove(entry_id) {
            return Err(EnterpriseError::NotFound(entry_id.into()));
        }
        self.metadata.remove(entry_id);
        Ok(())
    }

    pub fn is_allowed(&self, entry_id: &str) -> bool {
        self.allowed.contains(entry_id)
    }

    pub fn count(&self) -> usize {
        self.allowed.len()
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
    fn admits_checks_and_revokes_entries() {
        let mut reg = NodePermissioningEngine::new("admin").unwrap();
        assert!(matches!(reg.admit("other", "item_1", "ok"), Err(EnterpriseError::Unauthorized(_))));
        reg.admit("admin", "item_1", "active").unwrap();
        assert!(reg.is_allowed("item_1"));
        reg.revoke("admin", "item_1").unwrap();
        assert!(!reg.is_allowed("item_1"));
    }
}
