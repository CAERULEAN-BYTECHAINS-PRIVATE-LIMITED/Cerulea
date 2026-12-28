use std::collections::BTreeMap;

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "hazmat-manifest",
    title: "Hazardous Material Manifest",
    raw_category: "Supply Chain",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Digital MSDS and ADR/IATA dangerous goods manifest with carrier credential verification and incident reporting.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["HazmatManifest", "IncidentReport"];

pub const ACTIONS: &[&str] = &[
    "issue_manifest",
    "handover_carrier",
    "report_incident",
    "get_manifest",
    "anchor_record",
];

/// Represents one verifiable record anchored by hazardous-material-manifest.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for hazardous-material-manifest.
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

/// Builds the Blueprint fragment contributed by hazardous-material-manifest.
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
pub struct HazmatIncident {
    pub severity: String,
    pub description: String,
    pub reported_at: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HazmatManifest {
    pub id: String,
    pub un_class: String,
    pub transport_mode: String,
    pub current_carrier: String,
    pub msds_hash: String,
    pub incidents: Vec<HazmatIncident>,
}

/// Stateful dangerous goods manifest ledger enforcing carrier handover and incident tracking.
#[derive(Debug, Default)]
pub struct HazmatManifestEngine {
    manifests: BTreeMap<String, HazmatManifest>,
}

impl HazmatManifestEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn issue_manifest(
        &mut self,
        id: &str,
        un_class: &str,
        transport_mode: &str,
        carrier: &str,
        msds_doc: &[u8],
    ) -> Result<HazmatManifest, ModuleError> {
        require_non_empty(id, "id")?;
        require_non_empty(un_class, "un_class")?;
        require_non_empty(transport_mode, "transport_mode")?;
        require_non_empty(carrier, "carrier")?;
        if msds_doc.is_empty() {
            return Err(ModuleError::InvalidInput("MSDS document bytes are required.".into()));
        }
        if self.manifests.contains_key(id) {
            return Err(ModuleError::AlreadyExists(format!("Manifest '{id}' already exists.")));
        }
        let manifest = HazmatManifest {
            id: id.to_string(),
            un_class: un_class.to_string(),
            transport_mode: transport_mode.to_string(),
            current_carrier: carrier.to_string(),
            msds_hash: sha256_hex(msds_doc),
            incidents: Vec::new(),
        };
        self.manifests.insert(id.to_string(), manifest.clone());
        Ok(manifest)
    }

    pub fn handover_carrier(&mut self, id: &str, from: &str, to: &str) -> Result<(), ModuleError> {
        require_non_empty(to, "to")?;
        let m = self
            .manifests
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Manifest '{id}' not found.")))?;
        if m.current_carrier != from {
            return Err(ModuleError::Unauthorized("Only the current carrier can transfer custody.".into()));
        }
        m.current_carrier = to.to_string();
        Ok(())
    }

    pub fn report_incident(
        &mut self,
        id: &str,
        severity: &str,
        description: &str,
        now: u64,
    ) -> Result<(), ModuleError> {
        require_non_empty(severity, "severity")?;
        require_non_empty(description, "description")?;
        let m = self
            .manifests
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Manifest '{id}' not found.")))?;
        m.incidents.push(HazmatIncident {
            severity: severity.to_string(),
            description: description.to_string(),
            reported_at: now,
        });
        Ok(())
    }

    pub fn get_manifest(&self, id: &str) -> Option<&HazmatManifest> {
        self.manifests.get(id)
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
    fn engine_tracks_hazmat_handover_and_incidents() {
        let mut engine = HazmatManifestEngine::new();
        engine.issue_manifest("hm-1", "Class 3", "road", "carrier-a", b"msds-pdf").unwrap();
        assert!(engine.handover_carrier("hm-1", "wrong", "carrier-b").is_err());
        engine.handover_carrier("hm-1", "carrier-a", "carrier-b").unwrap();
        engine.report_incident("hm-1", "minor", "seal check delayed", 100).unwrap();
        assert_eq!(engine.get_manifest("hm-1").unwrap().incidents.len(), 1);
    }
}
