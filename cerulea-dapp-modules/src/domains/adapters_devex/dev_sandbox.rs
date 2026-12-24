use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "dev-sandbox",
    title: "Developer Sandbox",
    raw_category: "DevEx",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Local playground with mocks and inspectors.",
    depends_on: &["job-queue"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by dev-sandbox.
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
pub struct SandboxSession {
    pub session_id: String,
    pub owner: String,
    pub snapshots: Vec<BTreeMap<String, String>>,
    pub state: BTreeMap<String, String>,
}

/// Developer sandbox with state snapshots and instant rollback.
#[derive(Debug, Default)]
pub struct DevSandboxEngine {
    sessions: BTreeMap<String, SandboxSession>,
}

impl DevSandboxEngine {
    pub fn create(&mut self, session_id: &str, owner: &str) -> Result<(), ModuleError> {
        require_non_empty(session_id, "session_id")?;
        require_non_empty(owner, "owner")?;
        if self.sessions.contains_key(session_id) { return Err(ModuleError::AlreadyExists("Session exists.".into())); }
        self.sessions.insert(session_id.to_string(), SandboxSession { session_id: session_id.to_string(), owner: owner.to_string(), snapshots: Vec::new(), state: BTreeMap::new() });
        Ok(())
    }

    pub fn set_var(&mut self, session_id: &str, key: &str, val: &str) -> Result<(), ModuleError> {
        let s = self.sessions.get_mut(session_id).ok_or_else(|| ModuleError::NotFound("Session not found.".into()))?;
        s.state.insert(key.to_string(), val.to_string());
        Ok(())
    }

    pub fn snapshot(&mut self, session_id: &str) -> Result<usize, ModuleError> {
        let s = self.sessions.get_mut(session_id).ok_or_else(|| ModuleError::NotFound("Session not found.".into()))?;
        s.snapshots.push(s.state.clone());
        Ok(s.snapshots.len() - 1)
    }

    pub fn revert(&mut self, session_id: &str, snap_id: usize) -> Result<(), ModuleError> {
        let s = self.sessions.get_mut(session_id).ok_or_else(|| ModuleError::NotFound("Session not found.".into()))?;
        let snap = s.snapshots.get(snap_id).cloned().ok_or_else(|| ModuleError::NotFound("Snapshot not found.".into()))?;
        s.state = snap;
        Ok(())
    }

    pub fn get_var(&self, session_id: &str, key: &str) -> Option<&str> {
        self.sessions.get(session_id).and_then(|s| s.state.get(key)).map(|v| v.as_str())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::AdaptersDevex);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn snapshots_and_reverts_sandbox_state() {
        let mut sb = DevSandboxEngine::default();
        sb.create("s1", "alice").unwrap();
        sb.set_var("s1", "mode", "v1").unwrap();
        let snap = sb.snapshot("s1").unwrap();
        sb.set_var("s1", "mode", "v2").unwrap();
        sb.revert("s1", snap).unwrap();
        assert_eq!(sb.get_var("s1", "mode"), Some("v1"));
    }
}
