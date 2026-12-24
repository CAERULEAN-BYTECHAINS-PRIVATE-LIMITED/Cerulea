use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "logic-editor",
    title: "Logic and Actions Editor",
    raw_category: "data-logic",
    domain: DappDomain::DataLogicStorage,
    division: None,
    blurb: "Visual flows for triggers, actions, and checks.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by logic-editor.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use crate::types::ModuleError;
use crate::validator::require_non_empty;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LogicRule {
    pub id: String,
    pub trigger_event: String,
    pub action_name: String,
    pub enabled: bool,
}

/// Visual logic rule registry evaluating enabled trigger -> action bindings.
#[derive(Debug, Default)]
pub struct LogicEditorEngine {
    rules: BTreeMap<String, LogicRule>,
}

impl LogicEditorEngine {
    pub fn register_rule(&mut self, id: &str, trigger_event: &str, action_name: &str) -> Result<(), ModuleError> {
        require_non_empty(id, "id")?;
        require_non_empty(trigger_event, "trigger_event")?;
        require_non_empty(action_name, "action_name")?;
        self.rules.insert(id.to_string(), LogicRule { id: id.to_string(), trigger_event: trigger_event.to_string(), action_name: action_name.to_string(), enabled: true });
        Ok(())
    }

    pub fn set_enabled(&mut self, id: &str, enabled: bool) -> Result<(), ModuleError> {
        let rule = self.rules.get_mut(id).ok_or_else(|| ModuleError::NotFound("Rule not found.".into()))?;
        rule.enabled = enabled;
        Ok(())
    }

    pub fn actions_for_event(&self, event: &str) -> Vec<&str> {
        self.rules.values().filter(|r| r.enabled && r.trigger_event == event).map(|r| r.action_name.as_str()).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::DataLogicStorage);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn resolves_enabled_trigger_actions() {
        let mut eng = LogicEditorEngine::default();
        eng.register_rule("r1", "on_mint", "notify_owner").unwrap();
        assert_eq!(eng.actions_for_event("on_mint"), vec!["notify_owner"]);
        eng.set_enabled("r1", false).unwrap();
        assert!(eng.actions_for_event("on_mint").is_empty());
    }
}
