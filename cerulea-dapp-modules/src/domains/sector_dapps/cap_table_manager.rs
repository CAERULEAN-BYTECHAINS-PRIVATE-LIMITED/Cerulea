use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "cap-table-mgr",
    title: "Cap Table Manager",
    raw_category: "Enterprise",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Startup equity structure management: founders, investors, ESOPs, convertibles, and waterfall modelling with token-ready export.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["EquityHolding", "ShareClass"];

pub const ACTIONS: &[&str] = &[
    "define_share_class",
    "issue_shares",
    "transfer_shares",
    "ownership_bps",
    "total_issued",
    "anchor_record",
];

/// Represents one verifiable record anchored by cap-table-manager.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for cap-table-manager.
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

/// Builds the Blueprint fragment contributed by cap-table-manager.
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
pub struct ShareClass {
    pub id: String,
    pub name: String,
    pub authorized: u128,
    pub issued: u128,
    pub voting_multiplier: u64,
}

/// Stateful cap table engine managing share classes, issuances, transfers, and ownership bps.
#[derive(Debug, Default)]
pub struct CapTableEngine {
    classes: BTreeMap<String, ShareClass>,
    holdings: BTreeMap<(String, String), u128>,
}

impl CapTableEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn define_share_class(
        &mut self,
        id: &str,
        name: &str,
        authorized: u128,
        voting_multiplier: u64,
    ) -> Result<(), ModuleError> {
        require_non_empty(id, "id")?;
        require_non_empty(name, "name")?;
        require_positive_u128(authorized, "authorized")?;
        if self.classes.contains_key(id) {
            return Err(ModuleError::AlreadyExists(format!("Share class '{id}' already exists.")));
        }
        self.classes.insert(
            id.to_string(),
            ShareClass {
                id: id.to_string(),
                name: name.to_string(),
                authorized,
                issued: 0,
                voting_multiplier,
            },
        );
        Ok(())
    }

    pub fn issue_shares(
        &mut self,
        class_id: &str,
        holder_id: &str,
        quantity: u128,
    ) -> Result<(), ModuleError> {
        require_non_empty(holder_id, "holder_id")?;
        require_positive_u128(quantity, "quantity")?;
        let cls = self
            .classes
            .get_mut(class_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Share class '{class_id}' not found.")))?;
        let next = cls.issued.saturating_add(quantity);
        if next > cls.authorized {
            return Err(ModuleError::InvalidInput("Issuance exceeds authorized share count.".into()));
        }
        cls.issued = next;
        *self.holdings.entry((class_id.to_string(), holder_id.to_string())).or_insert(0) += quantity;
        Ok(())
    }

    pub fn transfer_shares(
        &mut self,
        class_id: &str,
        from: &str,
        to: &str,
        quantity: u128,
    ) -> Result<(), ModuleError> {
        require_non_empty(to, "to")?;
        require_positive_u128(quantity, "quantity")?;
        let from_key = (class_id.to_string(), from.to_string());
        let avail = self.holdings.get(&from_key).copied().unwrap_or(0);
        if avail < quantity {
            return Err(ModuleError::InsufficientBalance { available: avail, required: quantity });
        }
        self.holdings.insert(from_key, avail - quantity);
        *self.holdings.entry((class_id.to_string(), to.to_string())).or_insert(0) += quantity;
        Ok(())
    }

    pub fn total_issued(&self) -> u128 {
        self.classes.values().map(|c| c.issued).fold(0u128, u128::saturating_add)
    }

    pub fn ownership_bps(&self, holder_id: &str) -> u128 {
        let total = self.total_issued();
        if total == 0 {
            return 0;
        }
        let mine: u128 = self
            .holdings
            .iter()
            .filter(|((_, h), _)| h == holder_id)
            .map(|(_, &q)| q)
            .fold(0u128, u128::saturating_add);
        mine.saturating_mul(10_000) / total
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
    fn engine_manages_share_classes_issuance_and_ownership() {
        let mut engine = CapTableEngine::new();
        engine.define_share_class("common", "Common", 1_000_000, 1).unwrap();
        engine.issue_shares("common", "founder", 800_000).unwrap();
        engine.issue_shares("common", "esop", 200_000).unwrap();
        assert!(engine.issue_shares("common", "investor", 1).is_err());
        assert_eq!(engine.ownership_bps("founder"), 8_000);
        engine.transfer_shares("common", "founder", "investor", 100_000).unwrap();
        assert_eq!(engine.ownership_bps("investor"), 1_000);
    }
}
