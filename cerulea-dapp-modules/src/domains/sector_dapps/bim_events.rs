use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "bim-events",
    title: "BIM Events",
    raw_category: "Supply Chain",
    domain: DappDomain::SectorDapps,
    division: Some("shared"),
    blurb: "Provides Bim Events records for Construction Project Ledger (BIM Events).",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Bim Events"];

/// Builds the Blueprint fragment contributed by bim-events.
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
pub struct BimRevisionEvent { pub model_id: String, pub revision: u32, pub actor: String, pub doc_hash: String }

/// BIM model revision log enforcing monotonic revision numbering per model.
#[derive(Debug, Default)]
pub struct BimEventsLedger {
    events: BTreeMap<String, Vec<BimRevisionEvent>>,
}

impl BimEventsLedger {
    pub fn record_revision(&mut self, model_id: &str, actor: &str, doc_hash: &str) -> Result<u32, ModuleError> {
        require_non_empty(model_id, "model_id")?;
        require_non_empty(actor, "actor")?;
        require_non_empty(doc_hash, "doc_hash")?;
        let log = self.events.entry(model_id.to_string()).or_default();
        let rev = (log.len() as u32) + 1;
        log.push(BimRevisionEvent { model_id: model_id.to_string(), revision: rev, actor: actor.to_string(), doc_hash: doc_hash.to_string() });
        Ok(rev)
    }

    pub fn latest_revision(&self, model_id: &str) -> Option<&BimRevisionEvent> {
        self.events.get(model_id).and_then(|l| l.last())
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
    fn records_monotonic_bim_revisions() {
        let mut bim = BimEventsLedger::default();
        assert_eq!(bim.record_revision("m1", "arch", "0xh1").unwrap(), 1);
        assert_eq!(bim.record_revision("m1", "eng", "0xh2").unwrap(), 2);
        assert_eq!(bim.latest_revision("m1").unwrap().doc_hash, "0xh2");
    }
}
