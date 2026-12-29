use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "privacy-compliance",
    title: "Privacy & Compliance Guard",
    raw_category: "Security & Compliance",
    domain: "security_compliance",
    division: None,
    blurb: "Policy hooks to restrict or redact sensitive flows.",
    depends_on: &["api-gateway"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Privacy Compliance"];
pub const ACTIONS: &[&str] = &["set_rule", "get_rule", "history_count"];

pub const POLICY_RULE_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "key", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "value", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "version", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "updated_at", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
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
pub struct PolicyRule {
    pub key: String,
    pub value: String,
    pub version: u32,
    pub updated_at: u64,
}

/// Versioned policy engine supporting admin updates, immutable audit history, and active lookup.
pub struct PrivacyComplianceEngine {
    admin: String,
    rules: BTreeMap<String, PolicyRule>,
    history: Vec<PolicyRule>,
}

impl PrivacyComplianceEngine {
    pub fn new(admin: &str) -> Result<Self, EnterpriseError> {
        if admin.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("admin is required".into()));
        }
        Ok(Self { admin: admin.to_string(), rules: BTreeMap::new(), history: Vec::new() })
    }

    pub fn set_rule(&mut self, caller: &str, key: &str, value: &str, now: u64) -> Result<u32, EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can update policies".into()));
        }
        if key.trim().is_empty() || value.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("key and value are required".into()));
        }
        let next_version = self.rules.get(key).map(|r| r.version + 1).unwrap_or(1);
        let rule = PolicyRule { key: key.to_string(), value: value.to_string(), version: next_version, updated_at: now };
        self.rules.insert(key.to_string(), rule.clone());
        self.history.push(rule);
        Ok(next_version)
    }

    pub fn get_rule(&self, key: &str) -> Option<&PolicyRule> {
        self.rules.get(key)
    }

    pub fn history_count(&self) -> usize {
        self.history.len()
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
    fn versions_policy_updates_and_preserves_history() {
        let mut pe = PrivacyComplianceEngine::new("admin").unwrap();
        assert_eq!(pe.set_rule("admin", "retention_days", "365", 10).unwrap(), 1);
        assert_eq!(pe.set_rule("admin", "retention_days", "730", 20).unwrap(), 2);
        assert_eq!(pe.get_rule("retention_days").unwrap().value, "730");
        assert_eq!(pe.history_count(), 2);
    }
}
