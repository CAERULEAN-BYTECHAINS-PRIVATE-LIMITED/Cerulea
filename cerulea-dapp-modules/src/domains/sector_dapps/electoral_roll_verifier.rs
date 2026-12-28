use std::collections::{BTreeMap, BTreeSet};

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "electoral-roll-verifier",
    title: "Electoral Roll Verifier",
    raw_category: "Government",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Read-only voter eligibility verification with zero-knowledge proof presentation; no personal data exposed to verifying party.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["VoterCommitment", "VerificationLog"];

pub const ACTIONS: &[&str] = &[
    "register_commitment",
    "verify_eligibility",
    "revoke_commitment",
    "verification_count",
    "anchor_record",
];

/// Represents one verifiable record anchored by electoral-roll-verifier.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for electoral-roll-verifier.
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

/// Builds the Blueprint fragment contributed by electoral-roll-verifier.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

/// Stateful privacy-preserving electoral roll verifier operating purely on hashed commitments.
#[derive(Debug, Default)]
pub struct ElectoralRollVerifierEngine {
    commitments: BTreeMap<String, String>,
    revoked: BTreeSet<String>,
    verifications: Vec<(String, String, bool, u64)>,
}

impl ElectoralRollVerifierEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn register_commitment(
        &mut self,
        secret_preimage: &[u8],
        constituency: &str,
    ) -> Result<String, ModuleError> {
        require_non_empty(constituency, "constituency")?;
        if secret_preimage.is_empty() {
            return Err(ModuleError::InvalidInput("Commitment preimage cannot be empty.".into()));
        }
        let commitment = sha256_hex(secret_preimage);
        if self.commitments.contains_key(&commitment) {
            return Err(ModuleError::AlreadyExists("Commitment already registered.".into()));
        }
        self.commitments.insert(commitment.clone(), constituency.to_string());
        Ok(commitment)
    }

    pub fn verify_eligibility(
        &mut self,
        commitment: &str,
        constituency: &str,
        verifier_id: &str,
        now: u64,
    ) -> bool {
        let valid = !self.revoked.contains(commitment)
            && self.commitments.get(commitment).map(String::as_str) == Some(constituency);
        self.verifications.push((commitment.to_string(), verifier_id.to_string(), valid, now));
        valid
    }

    pub fn revoke_commitment(&mut self, commitment: &str) -> Result<(), ModuleError> {
        if !self.commitments.contains_key(commitment) {
            return Err(ModuleError::NotFound("Commitment not found.".into()));
        }
        self.revoked.insert(commitment.to_string());
        Ok(())
    }

    pub fn verification_count(&self) -> usize {
        self.verifications.len()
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
    fn engine_verifies_commitments_without_pii() {
        let mut engine = ElectoralRollVerifierEngine::new();
        let c = engine.register_commitment(b"voter-secret-1", "CONST-42").unwrap();
        assert!(engine.verify_eligibility(&c, "CONST-42", "booth-1", 10));
        assert!(!engine.verify_eligibility(&c, "CONST-99", "booth-1", 11));
        engine.revoke_commitment(&c).unwrap();
        assert!(!engine.verify_eligibility(&c, "CONST-42", "booth-1", 12));
        assert_eq!(engine.verification_count(), 3);
    }
}
