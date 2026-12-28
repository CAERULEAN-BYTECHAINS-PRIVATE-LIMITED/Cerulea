use std::collections::BTreeMap;

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "arbitration-vault",
    title: "Arbitration Evidence Vault",
    raw_category: "Legal",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Neutral, tamper-proof document submission and custody for arbitration and mediation proceedings with arbitrator-credentialed sign-off.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["EvidenceItem", "CustodyEvent"];

pub const ACTIONS: &[&str] = &[
    "open_case",
    "submit_evidence",
    "transfer_custody",
    "seal_case",
    "custody_chain",
    "anchor_record",
];

/// Represents one verifiable record anchored by arbitration-evidence-vault.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for arbitration-evidence-vault.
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

/// Builds the Blueprint fragment contributed by arbitration-evidence-vault.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ArbitrationCase {
    pub case_id: String,
    pub arbitrators: Vec<String>,
    pub sealed: bool,
    pub created_at: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EvidenceItem {
    pub id: String,
    pub case_id: String,
    pub submitter: String,
    pub custodian: String,
    pub content_hash: String,
    pub submitted_at: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CustodyEvent {
    pub seq: u64,
    pub evidence_id: String,
    pub from_actor: String,
    pub to_actor: String,
    pub note: String,
    pub recorded_at: u64,
}

/// Stateful arbitration evidence vault enforcing arbitrator-gated custody and case sealing.
#[derive(Debug, Default)]
pub struct ArbitrationVaultEngine {
    cases: BTreeMap<String, ArbitrationCase>,
    evidence: BTreeMap<String, EvidenceItem>,
    custody_log: Vec<CustodyEvent>,
}

impl ArbitrationVaultEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn open_case(
        &mut self,
        case_id: &str,
        arbitrators: Vec<String>,
        now: u64,
    ) -> Result<ArbitrationCase, ModuleError> {
        require_non_empty(case_id, "case_id")?;
        if arbitrators.is_empty() {
            return Err(ModuleError::InvalidInput("At least one arbitrator is required.".into()));
        }
        if self.cases.contains_key(case_id) {
            return Err(ModuleError::AlreadyExists(format!("Case '{case_id}' already exists.")));
        }
        let item = ArbitrationCase {
            case_id: case_id.to_string(),
            arbitrators,
            sealed: false,
            created_at: now,
        };
        self.cases.insert(case_id.to_string(), item.clone());
        Ok(item)
    }

    pub fn submit_evidence(
        &mut self,
        id: &str,
        case_id: &str,
        submitter: &str,
        payload: &[u8],
        now: u64,
    ) -> Result<EvidenceItem, ModuleError> {
        require_non_empty(id, "id")?;
        require_non_empty(submitter, "submitter")?;
        let case = self
            .cases
            .get(case_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Case '{case_id}' not found.")))?;
        if case.sealed {
            return Err(ModuleError::InvalidInput("Cannot submit evidence to a sealed case.".into()));
        }
        if self.evidence.contains_key(id) {
            return Err(ModuleError::AlreadyExists(format!("Evidence '{id}' already exists.")));
        }
        let hash = sha256_hex(payload);
        let item = EvidenceItem {
            id: id.to_string(),
            case_id: case_id.to_string(),
            submitter: submitter.to_string(),
            custodian: submitter.to_string(),
            content_hash: hash,
            submitted_at: now,
        };
        self.evidence.insert(id.to_string(), item.clone());
        self.custody_log.push(CustodyEvent {
            seq: (self.custody_log.len() as u64) + 1,
            evidence_id: id.to_string(),
            from_actor: submitter.to_string(),
            to_actor: submitter.to_string(),
            note: "submitted".into(),
            recorded_at: now,
        });
        Ok(item)
    }

    pub fn transfer_custody(
        &mut self,
        evidence_id: &str,
        from_actor: &str,
        to_actor: &str,
        note: &str,
        now: u64,
    ) -> Result<(), ModuleError> {
        require_non_empty(to_actor, "to_actor")?;
        let item = self
            .evidence
            .get_mut(evidence_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Evidence '{evidence_id}' not found.")))?;
        if item.custodian != from_actor {
            return Err(ModuleError::Unauthorized("Only the current custodian can transfer custody.".into()));
        }
        item.custodian = to_actor.to_string();
        self.custody_log.push(CustodyEvent {
            seq: (self.custody_log.len() as u64) + 1,
            evidence_id: evidence_id.to_string(),
            from_actor: from_actor.to_string(),
            to_actor: to_actor.to_string(),
            note: note.trim().to_string(),
            recorded_at: now,
        });
        Ok(())
    }

    pub fn seal_case(&mut self, case_id: &str, arbitrator: &str) -> Result<(), ModuleError> {
        let case = self
            .cases
            .get_mut(case_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Case '{case_id}' not found.")))?;
        if !case.arbitrators.iter().any(|a| a == arbitrator) {
            return Err(ModuleError::Unauthorized("Only an assigned arbitrator can seal the case.".into()));
        }
        case.sealed = true;
        Ok(())
    }

    pub fn custody_chain(&self, evidence_id: &str) -> Vec<&CustodyEvent> {
        self.custody_log
            .iter()
            .filter(|e| e.evidence_id == evidence_id)
            .collect()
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
    fn engine_tracks_custody_and_seals_case() {
        let mut engine = ArbitrationVaultEngine::new();
        engine.open_case("case-1", vec!["arb-1".into()], 10).unwrap();
        let ev = engine.submit_evidence("ev-1", "case-1", "claimant", b"contract pdf bytes", 11).unwrap();
        assert_eq!(ev.content_hash.len(), 64);
        assert!(engine.transfer_custody("ev-1", "respondent", "arb-1", "bad", 12).is_err());
        engine.transfer_custody("ev-1", "claimant", "arb-1", "handed over", 13).unwrap();
        assert_eq!(engine.custody_chain("ev-1").len(), 2);
        assert!(engine.seal_case("case-1", "claimant").is_err());
        engine.seal_case("case-1", "arb-1").unwrap();
        assert!(engine.submit_evidence("ev-2", "case-1", "claimant", b"late", 14).is_err());
    }
}
