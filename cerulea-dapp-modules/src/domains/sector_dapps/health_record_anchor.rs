use std::collections::BTreeMap;

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "health-record-anchor",
    title: "Health Record Anchor",
    raw_category: "Healthcare",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Hash and timestamp clinical documents with issuing clinician credential and ABHA health ID linkage.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["HealthRecordAnchor", "ClinicianAttestation"];

pub const ACTIONS: &[&str] = &[
    "anchor_document",
    "verify_document",
    "revoke_document",
    "records_for_patient",
    "anchor_record",
];

/// Represents one verifiable record anchored by health-record-anchor.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for health-record-anchor.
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

/// Builds the Blueprint fragment contributed by health-record-anchor.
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
pub struct HealthDocumentAnchor {
    pub id: String,
    pub abha_hash: String,
    pub clinician_id: String,
    pub doc_type: String,
    pub content_hash: String,
    pub issued_at: u64,
    pub expires_at: Option<u64>,
    pub revoked: bool,
}

/// Stateful clinical document anchoring registry with ABHA hashing and expiry verification.
#[derive(Debug, Default)]
pub struct HealthRecordAnchorEngine {
    anchors: BTreeMap<String, HealthDocumentAnchor>,
}

impl HealthRecordAnchorEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn anchor_document(
        &mut self,
        id: &str,
        abha_id: &str,
        clinician_id: &str,
        doc_type: &str,
        document: &[u8],
        expires_at: Option<u64>,
        now: u64,
    ) -> Result<HealthDocumentAnchor, ModuleError> {
        require_non_empty(id, "id")?;
        require_non_empty(abha_id, "abha_id")?;
        require_non_empty(clinician_id, "clinician_id")?;
        require_non_empty(doc_type, "doc_type")?;
        if document.is_empty() {
            return Err(ModuleError::InvalidInput("Clinical document bytes are required.".into()));
        }
        if self.anchors.contains_key(id) {
            return Err(ModuleError::AlreadyExists(format!("Anchor '{id}' already exists.")));
        }
        let anchor = HealthDocumentAnchor {
            id: id.to_string(),
            abha_hash: sha256_hex(abha_id.as_bytes()),
            clinician_id: clinician_id.to_string(),
            doc_type: doc_type.to_string(),
            content_hash: sha256_hex(document),
            issued_at: now,
            expires_at,
            revoked: false,
        };
        self.anchors.insert(id.to_string(), anchor.clone());
        Ok(anchor)
    }

    pub fn verify_document(&self, id: &str, document: &[u8], now: u64) -> Result<bool, ModuleError> {
        let a = self
            .anchors
            .get(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Anchor '{id}' not found.")))?;
        if a.revoked {
            return Ok(false);
        }
        if let Some(exp) = a.expires_at {
            if now > exp {
                return Ok(false);
            }
        }
        Ok(sha256_hex(document) == a.content_hash)
    }

    pub fn revoke_document(&mut self, id: &str, clinician_id: &str) -> Result<(), ModuleError> {
        let a = self
            .anchors
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Anchor '{id}' not found.")))?;
        if a.clinician_id != clinician_id {
            return Err(ModuleError::Unauthorized("Only the issuing clinician can revoke.".into()));
        }
        a.revoked = true;
        Ok(())
    }

    pub fn records_for_patient(&self, abha_id: &str) -> Vec<&HealthDocumentAnchor> {
        let target = sha256_hex(abha_id.as_bytes());
        self.anchors.values().filter(|a| a.abha_hash == target).collect()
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
    fn engine_anchors_verifies_and_revokes_clinical_records() {
        let mut engine = HealthRecordAnchorEngine::new();
        engine.anchor_document("hr-1", "ABHA-1234", "dr-1", "prescription", b"rx-data", Some(200), 10).unwrap();
        assert!(engine.verify_document("hr-1", b"rx-data", 100).unwrap());
        assert!(!engine.verify_document("hr-1", b"tampered", 100).unwrap());
        assert!(!engine.verify_document("hr-1", b"rx-data", 201).unwrap());
        assert_eq!(engine.records_for_patient("ABHA-1234").len(), 1);
        engine.revoke_document("hr-1", "dr-1").unwrap();
        assert!(!engine.verify_document("hr-1", b"rx-data", 100).unwrap());
    }
}
