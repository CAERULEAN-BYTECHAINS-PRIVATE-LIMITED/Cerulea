use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "recall-hub",
    title: "Recall Coordination Hub",
    raw_category: "Supply Chain",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Multi-party product recall orchestration with affected batch identification, downstream customer alerting, and regulator notification workflow.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["RecallNotice", "AffectedBatch"];

pub const ACTIONS: &[&str] = &[
    "open_recall",
    "acknowledge_recall",
    "close_recall",
    "unacknowledged_parties",
    "anchor_record",
];

/// Represents one verifiable record anchored by recall-coordination-hub.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for recall-coordination-hub.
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

/// Builds the Blueprint fragment contributed by recall-coordination-hub.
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
pub struct RecallNotice {
    pub recall_id: String,
    pub batch_ids: Vec<String>,
    pub notified_parties: BTreeSet<String>,
    pub acknowledged: BTreeSet<String>,
    pub closed: bool,
}

/// Stateful multi-party product recall hub tracking batch alerts and party acknowledgments.
#[derive(Debug, Default)]
pub struct RecallHubEngine {
    recalls: BTreeMap<String, RecallNotice>,
}

impl RecallHubEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn open_recall(
        &mut self,
        recall_id: &str,
        batch_ids: Vec<String>,
        parties: Vec<String>,
    ) -> Result<RecallNotice, ModuleError> {
        require_non_empty(recall_id, "recall_id")?;
        if batch_ids.is_empty() || parties.is_empty() {
            return Err(ModuleError::InvalidInput("Affected batches and parties are required.".into()));
        }
        if self.recalls.contains_key(recall_id) {
            return Err(ModuleError::AlreadyExists(format!("Recall '{recall_id}' already exists.")));
        }
        let notice = RecallNotice {
            recall_id: recall_id.to_string(),
            batch_ids,
            notified_parties: parties.into_iter().collect(),
            acknowledged: BTreeSet::new(),
            closed: false,
        };
        self.recalls.insert(recall_id.to_string(), notice.clone());
        Ok(notice)
    }

    pub fn acknowledge_recall(&mut self, recall_id: &str, party_id: &str) -> Result<(), ModuleError> {
        let r = self
            .recalls
            .get_mut(recall_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Recall '{recall_id}' not found.")))?;
        if !r.notified_parties.contains(party_id) {
            return Err(ModuleError::Unauthorized("Party is not part of this recall.".into()));
        }
        r.acknowledged.insert(party_id.to_string());
        Ok(())
    }

    pub fn unacknowledged_parties(&self, recall_id: &str) -> Result<Vec<String>, ModuleError> {
        let r = self
            .recalls
            .get(recall_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Recall '{recall_id}' not found.")))?;
        Ok(r.notified_parties.difference(&r.acknowledged).cloned().collect())
    }

    pub fn close_recall(&mut self, recall_id: &str) -> Result<(), ModuleError> {
        let r = self
            .recalls
            .get_mut(recall_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Recall '{recall_id}' not found.")))?;
        if r.acknowledged.len() < r.notified_parties.len() {
            return Err(ModuleError::InvalidInput("All notified parties must acknowledge before closing.".into()));
        }
        r.closed = true;
        Ok(())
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
    fn engine_coordinates_multi_party_recall_acknowledgments() {
        let mut engine = RecallHubEngine::new();
        engine.open_recall("rc-1", vec!["B100".into()], vec!["dist-a".into(), "dist-b".into()]).unwrap();
        engine.acknowledge_recall("rc-1", "dist-a").unwrap();
        assert_eq!(engine.unacknowledged_parties("rc-1").unwrap(), vec!["dist-b".to_string()]);
        assert!(engine.close_recall("rc-1").is_err());
        engine.acknowledge_recall("rc-1", "dist-b").unwrap();
        engine.close_recall("rc-1").unwrap();
    }
}
