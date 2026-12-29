use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "ent-workflow",
    title: "Workflow Engine",
    raw_category: "Enterprise",
    domain: "enterprise",
    division: Some("enterprise"),
    blurb: "Automate multi-step business processes with on-chain state and approvals.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Workflow Engine"];
pub const ACTIONS: &[&str] = &["allow_transition", "start", "transition", "instance"];

pub const WORKFLOW_INSTANCE_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "instance_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "definition_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "state", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "history_json", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "context_payload", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: true },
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
pub struct WorkflowInstance {
    pub instance_id: String,
    pub definition_id: String,
    pub state: String,
    pub history: Vec<String>,
}

/// Finite-state workflow engine validating allowed transitions and tracking state history.
pub struct EnterpriseWorkflowEngine {
    transitions: BTreeMap<String, BTreeMap<String, BTreeSet<String>>>,
    instances: BTreeMap<String, WorkflowInstance>,
}

impl EnterpriseWorkflowEngine {
    pub fn new() -> Self {
        Self {
            transitions: BTreeMap::new(),
            instances: BTreeMap::new(),
        }
    }

    pub fn allow_transition(&mut self, definition_id: &str, from: &str, to: &str) -> Result<(), EnterpriseError> {
        if definition_id.trim().is_empty() || from.trim().is_empty() || to.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("definition_id, from, and to required".into()));
        }
        self.transitions
            .entry(definition_id.to_string())
            .or_default()
            .entry(from.to_string())
            .or_default()
            .insert(to.to_string());
        Ok(())
    }

    pub fn start(&mut self, instance_id: &str, definition_id: &str, initial_state: &str) -> Result<(), EnterpriseError> {
        if self.instances.contains_key(instance_id) {
            return Err(EnterpriseError::AlreadyExists(instance_id.into()));
        }
        self.instances.insert(
            instance_id.to_string(),
            WorkflowInstance {
                instance_id: instance_id.to_string(),
                definition_id: definition_id.to_string(),
                state: initial_state.to_string(),
                history: vec![initial_state.to_string()],
            },
        );
        Ok(())
    }

    pub fn transition(&mut self, instance_id: &str, next_state: &str) -> Result<(), EnterpriseError> {
        let inst = self
            .instances
            .get_mut(instance_id)
            .ok_or_else(|| EnterpriseError::NotFound(instance_id.into()))?;
        let allowed = self
            .transitions
            .get(&inst.definition_id)
            .and_then(|m| m.get(&inst.state))
            .map(|s| s.contains(next_state))
            .unwrap_or(false);
        if !allowed {
            return Err(EnterpriseError::Restricted(format!(
                "invalid transition {} -> {}",
                inst.state, next_state
            )));
        }
        inst.state = next_state.to_string();
        inst.history.push(next_state.to_string());
        Ok(())
    }

    pub fn instance(&self, instance_id: &str) -> Option<&WorkflowInstance> {
        self.instances.get(instance_id)
    }
}

impl Default for EnterpriseWorkflowEngine {
    fn default() -> Self {
        Self::new()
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
    fn enforces_guarded_workflow_transitions() {
        let mut wf = EnterpriseWorkflowEngine::new();
        wf.allow_transition("po_flow", "draft", "review").unwrap();
        wf.allow_transition("po_flow", "review", "approved").unwrap();
        wf.start("po_1", "po_flow", "draft").unwrap();

        assert!(matches!(
            wf.transition("po_1", "approved"),
            Err(EnterpriseError::Restricted(_))
        ));
        wf.transition("po_1", "review").unwrap();
        wf.transition("po_1", "approved").unwrap();
        assert_eq!(wf.instance("po_1").unwrap().history, vec!["draft", "review", "approved"]);
    }
}
