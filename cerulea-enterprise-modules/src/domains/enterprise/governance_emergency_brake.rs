use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "emergency-brake",
    title: "Governance Emergency Brake",
    raw_category: "Enterprise",
    domain: "enterprise",
    division: Some("enterprise"),
    blurb: "Consortium-controlled circuit breaker to pause specific contract functions or tx types.",
    depends_on: &["consensus"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Governance Emergency Brake"];
pub const ACTIONS: &[&str] = &["trigger_pause", "vote_resume", "ensure_active"];

pub const BRAKE_STATE_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "scope", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "paused", field_type: "boolean", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "reason_hash", field_type: "hash", storage: FieldStorage::OnChain, required: false, unique: false, private: false },
    FieldSchema { name: "resume_votes", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "incident_report", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: true },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

/// Consortium circuit breaker allowing threshold guardians to pause or resume
/// specific scopes (functions or tx types) with recorded reasons.
pub struct EmergencyBrakeEngine {
    threshold: usize,
    guardians: BTreeSet<String>,
    paused_scopes: BTreeMap<String, String>,
    pending_resume_votes: BTreeMap<String, BTreeSet<String>>,
}

impl EmergencyBrakeEngine {
    pub fn new(threshold: usize, guardians: &[&str]) -> Result<Self, EnterpriseError> {
        if guardians.is_empty() || threshold == 0 || threshold > guardians.len() {
            return Err(EnterpriseError::InvalidInput("invalid guardian threshold".into()));
        }
        Ok(Self {
            threshold,
            guardians: guardians.iter().map(|g| (*g).to_string()).collect(),
            paused_scopes: BTreeMap::new(),
            pending_resume_votes: BTreeMap::new(),
        })
    }

    /// Any single guardian can trigger an immediate pause during an incident.
    pub fn trigger_pause(&mut self, caller: &str, scope: &str, reason: &str) -> Result<(), EnterpriseError> {
        if !self.guardians.contains(caller) {
            return Err(EnterpriseError::Unauthorized("only guardian can trigger emergency brake".into()));
        }
        if scope.trim().is_empty() || reason.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("scope and reason required".into()));
        }
        self.paused_scopes.insert(scope.to_string(), reason.to_string());
        self.pending_resume_votes.remove(scope);
        Ok(())
    }

    /// Resuming requires threshold quorum of guardians.
    pub fn vote_resume(&mut self, caller: &str, scope: &str) -> Result<bool, EnterpriseError> {
        if !self.guardians.contains(caller) {
            return Err(EnterpriseError::Unauthorized("only guardian can vote to resume".into()));
        }
        if !self.paused_scopes.contains_key(scope) {
            return Err(EnterpriseError::NotFound("scope is not currently paused".into()));
        }
        let votes = self.pending_resume_votes.entry(scope.to_string()).or_default();
        votes.insert(caller.to_string());
        if votes.len() >= self.threshold {
            self.paused_scopes.remove(scope);
            self.pending_resume_votes.remove(scope);
            return Ok(true);
        }
        Ok(false)
    }

    pub fn ensure_active(&self, scope: &str) -> Result<(), EnterpriseError> {
        if let Some(reason) = self.paused_scopes.get(scope) {
            return Err(EnterpriseError::Frozen(format!("{scope}: {reason}")));
        }
        Ok(())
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
    fn single_guardian_pauses_and_quorum_resumes() {
        let mut brake = EmergencyBrakeEngine::new(2, &["g1", "g2", "g3"]).unwrap();
        brake.trigger_pause("g1", "bridge.withdraw", "exploit alert").unwrap();
        assert!(matches!(
            brake.ensure_active("bridge.withdraw"),
            Err(EnterpriseError::Frozen(_))
        ));
        assert!(!brake.vote_resume("g1", "bridge.withdraw").unwrap());
        assert!(brake.vote_resume("g2", "bridge.withdraw").unwrap());
        assert!(brake.ensure_active("bridge.withdraw").is_ok());
    }
}
