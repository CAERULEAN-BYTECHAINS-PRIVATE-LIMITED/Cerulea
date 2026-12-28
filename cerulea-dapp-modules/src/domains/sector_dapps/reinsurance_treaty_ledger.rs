use std::collections::BTreeMap;

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "reinsurance-treaty",
    title: "Reinsurance Treaty Ledger",
    raw_category: "Insurance",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Treaty and facultative reinsurance agreement anchoring with bordereau submission, loss event data sharing, and settlement waterfall.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["ReinsuranceTreaty", "Bordereau"];

pub const ACTIONS: &[&str] = &[
    "create_treaty",
    "submit_bordereau",
    "calculate_loss_split",
    "get_treaty",
    "anchor_record",
];

/// Represents one verifiable record anchored by reinsurance-treaty-ledger.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for reinsurance-treaty-ledger.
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

/// Builds the Blueprint fragment contributed by reinsurance-treaty-ledger.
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
pub struct BordereauEntry {
    pub period: String,
    pub total_loss: u128,
    pub data_hash: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ReinsuranceTreaty {
    pub id: String,
    pub cedent: String,
    pub reinsurer: String,
    pub retention: u128,
    pub limit: u128,
    pub quota_share_bps: u16,
    pub bordereaux: Vec<BordereauEntry>,
}

/// Stateful reinsurance treaty ledger computing excess-of-loss and quota-share settlements.
#[derive(Debug, Default)]
pub struct ReinsuranceTreatyEngine {
    treaties: BTreeMap<String, ReinsuranceTreaty>,
}

impl ReinsuranceTreatyEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn create_treaty(&mut self, treaty: ReinsuranceTreaty) -> Result<(), ModuleError> {
        require_non_empty(&treaty.id, "id")?;
        require_non_empty(&treaty.cedent, "cedent")?;
        require_non_empty(&treaty.reinsurer, "reinsurer")?;
        if treaty.quota_share_bps > 10_000 {
            return Err(ModuleError::InvalidInput("quota_share_bps cannot exceed 10000.".into()));
        }
        if self.treaties.contains_key(&treaty.id) {
            return Err(ModuleError::AlreadyExists(format!("Treaty '{}' already exists.", treaty.id)));
        }
        self.treaties.insert(treaty.id.clone(), treaty);
        Ok(())
    }

    pub fn submit_bordereau(
        &mut self,
        treaty_id: &str,
        period: &str,
        total_loss: u128,
        payload: &[u8],
    ) -> Result<BordereauEntry, ModuleError> {
        require_non_empty(period, "period")?;
        if payload.is_empty() {
            return Err(ModuleError::InvalidInput("Bordereau payload bytes are required.".into()));
        }
        let t = self
            .treaties
            .get_mut(treaty_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Treaty '{treaty_id}' not found.")))?;
        let entry = BordereauEntry {
            period: period.to_string(),
            total_loss,
            data_hash: sha256_hex(payload),
        };
        t.bordereaux.push(entry.clone());
        Ok(entry)
    }

    pub fn calculate_loss_split(&self, treaty_id: &str, loss_amount: u128) -> Result<(u128, u128), ModuleError> {
        require_positive_u128(loss_amount, "loss_amount")?;
        let t = self
            .treaties
            .get(treaty_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Treaty '{treaty_id}' not found.")))?;
        let excess = loss_amount.saturating_sub(t.retention).min(t.limit);
        let reinsurer_share = excess.saturating_mul(u128::from(t.quota_share_bps)) / 10_000;
        let cedent_share = loss_amount.saturating_sub(reinsurer_share);
        Ok((cedent_share, reinsurer_share))
    }

    pub fn get_treaty(&self, treaty_id: &str) -> Option<&ReinsuranceTreaty> {
        self.treaties.get(treaty_id)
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
    fn engine_computes_excess_of_loss_and_bordereau() {
        let mut engine = ReinsuranceTreatyEngine::new();
        engine
            .create_treaty(ReinsuranceTreaty {
                id: "tr-1".into(),
                cedent: "ins-a".into(),
                reinsurer: "re-b".into(),
                retention: 1_000,
                limit: 5_000,
                quota_share_bps: 8_000,
                bordereaux: Vec::new(),
            })
            .unwrap();
        let b = engine.submit_bordereau("tr-1", "2026-Q4", 3_000, b"csv-bytes").unwrap();
        assert_eq!(b.data_hash.len(), 64);
        assert_eq!(engine.calculate_loss_split("tr-1", 3_000).unwrap(), (1_400, 1_600));
    }
}
