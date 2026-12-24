use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "quality-recalls",
    title: "Quality Recalls",
    raw_category: "Supply Chain",
    domain: DappDomain::SectorDapps,
    division: Some("shared"),
    blurb: "Provides Quality Recalls records for Supply Chain Provenance.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Quality Recalls"];

/// Builds the Blueprint fragment contributed by quality-recalls.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use std::collections::BTreeSet;
use crate::types::ModuleError;
use crate::validator::require_non_empty;

/// Product quality recall registry tracking affected batches and acknowledgements.
#[derive(Debug, Default)]
pub struct QualityRecallsEngine {
    recalled_batches: BTreeMap<String, String>,
    acknowledged: BTreeSet<(String, String)>,
}

impl QualityRecallsEngine {
    pub fn issue_recall(&mut self, batch_id: &str, reason: &str) -> Result<(), ModuleError> {
        require_non_empty(batch_id, "batch_id")?;
        require_non_empty(reason, "reason")?;
        self.recalled_batches.insert(batch_id.to_string(), reason.to_string());
        Ok(())
    }

    pub fn is_recalled(&self, batch_id: &str) -> bool { self.recalled_batches.contains_key(batch_id) }

    pub fn acknowledge(&mut self, batch_id: &str, party: &str) -> Result<(), ModuleError> {
        if !self.is_recalled(batch_id) { return Err(ModuleError::NotFound("Batch not recalled.".into())); }
        self.acknowledged.insert((batch_id.to_string(), party.to_string()));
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
        assert_eq!(frag.domain, DappDomain::SectorDapps);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn tracks_batch_recalls_and_acknowledgements() {
        let mut rec = QualityRecallsEngine::default();
        rec.issue_recall("BATCH-9", "Seal defect").unwrap();
        assert!(rec.is_recalled("BATCH-9"));
        assert!(rec.acknowledge("BATCH-9", "dist_1").is_ok());
        assert!(rec.acknowledge("BATCH-OK", "dist_1").is_err());
    }
}
