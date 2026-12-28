use std::collections::BTreeMap;

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "clinical-trial-registry",
    title: "Clinical Trial Registry",
    raw_category: "Healthcare",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Immutable trial protocol registration, participant enrollment records, and result data anchoring for regulatory submission.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["ClinicalTrial", "TrialEnrollment"];

pub const ACTIONS: &[&str] = &[
    "register_trial",
    "enroll_participant",
    "log_adverse_event",
    "publish_results",
    "get_trial",
    "anchor_record",
];

/// Represents one verifiable record anchored by clinical-trial-registry.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for clinical-trial-registry.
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

/// Builds the Blueprint fragment contributed by clinical-trial-registry.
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
pub enum TrialStatus {
    Enrolling,
    Completed,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AdverseEvent {
    pub severity: String,
    pub summary: String,
    pub recorded_at: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ClinicalTrial {
    pub trial_id: String,
    pub sponsor_id: String,
    pub phase: String,
    pub protocol_hash: String,
    pub results_hash: Option<String>,
    pub participants: Vec<String>,
    pub adverse_events: Vec<AdverseEvent>,
    pub status: TrialStatus,
    pub registered_at: u64,
}

/// Stateful clinical trial registry anchoring protocols, enrollments, adverse events, and results.
#[derive(Debug, Default)]
pub struct ClinicalTrialRegistryEngine {
    trials: BTreeMap<String, ClinicalTrial>,
}

impl ClinicalTrialRegistryEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn register_trial(
        &mut self,
        trial_id: &str,
        sponsor_id: &str,
        phase: &str,
        protocol: &[u8],
        now: u64,
    ) -> Result<ClinicalTrial, ModuleError> {
        require_non_empty(trial_id, "trial_id")?;
        require_non_empty(sponsor_id, "sponsor_id")?;
        require_non_empty(phase, "phase")?;
        if protocol.is_empty() {
            return Err(ModuleError::InvalidInput("Trial protocol bytes are required.".into()));
        }
        if self.trials.contains_key(trial_id) {
            return Err(ModuleError::AlreadyExists(format!("Trial '{trial_id}' already exists.")));
        }
        let trial = ClinicalTrial {
            trial_id: trial_id.to_string(),
            sponsor_id: sponsor_id.to_string(),
            phase: phase.to_string(),
            protocol_hash: sha256_hex(protocol),
            results_hash: None,
            participants: Vec::new(),
            adverse_events: Vec::new(),
            status: TrialStatus::Enrolling,
            registered_at: now,
        };
        self.trials.insert(trial_id.to_string(), trial.clone());
        Ok(trial)
    }

    pub fn enroll_participant(
        &mut self,
        trial_id: &str,
        participant_pseudonym: &str,
    ) -> Result<usize, ModuleError> {
        require_non_empty(participant_pseudonym, "participant_pseudonym")?;
        let trial = self
            .trials
            .get_mut(trial_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Trial '{trial_id}' not found.")))?;
        if trial.status != TrialStatus::Enrolling {
            return Err(ModuleError::InvalidInput("Trial is closed to new enrollments.".into()));
        }
        if trial.participants.iter().any(|p| p == participant_pseudonym) {
            return Err(ModuleError::AlreadyExists("Participant already enrolled.".into()));
        }
        trial.participants.push(participant_pseudonym.to_string());
        Ok(trial.participants.len())
    }

    pub fn log_adverse_event(
        &mut self,
        trial_id: &str,
        severity: &str,
        summary: &str,
        now: u64,
    ) -> Result<(), ModuleError> {
        require_non_empty(severity, "severity")?;
        require_non_empty(summary, "summary")?;
        let trial = self
            .trials
            .get_mut(trial_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Trial '{trial_id}' not found.")))?;
        trial.adverse_events.push(AdverseEvent {
            severity: severity.to_string(),
            summary: summary.to_string(),
            recorded_at: now,
        });
        Ok(())
    }

    pub fn publish_results(&mut self, trial_id: &str, sponsor_id: &str, results: &[u8]) -> Result<String, ModuleError> {
        if results.is_empty() {
            return Err(ModuleError::InvalidInput("Trial results payload is required.".into()));
        }
        let trial = self
            .trials
            .get_mut(trial_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Trial '{trial_id}' not found.")))?;
        if trial.sponsor_id != sponsor_id {
            return Err(ModuleError::Unauthorized("Only the trial sponsor can publish results.".into()));
        }
        if trial.status == TrialStatus::Completed {
            return Err(ModuleError::InvalidInput("Results have already been published.".into()));
        }
        let hash = sha256_hex(results);
        trial.results_hash = Some(hash.clone());
        trial.status = TrialStatus::Completed;
        Ok(hash)
    }

    pub fn get_trial(&self, trial_id: &str) -> Option<&ClinicalTrial> {
        self.trials.get(trial_id)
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
    fn engine_runs_clinical_trial_lifecycle() {
        let mut engine = ClinicalTrialRegistryEngine::new();
        engine.register_trial("ct-1", "sponsor-a", "Phase III", b"protocol-v1", 10).unwrap();
        assert_eq!(engine.enroll_participant("ct-1", "subj-hash-1").unwrap(), 1);
        assert!(engine.enroll_participant("ct-1", "subj-hash-1").is_err());
        engine.log_adverse_event("ct-1", "mild", "transient headache", 20).unwrap();
        assert!(engine.publish_results("ct-1", "other", b"results").is_err());
        let hash = engine.publish_results("ct-1", "sponsor-a", b"final-results").unwrap();
        assert_eq!(hash.len(), 64);
        assert!(engine.enroll_participant("ct-1", "subj-hash-2").is_err());
    }
}
