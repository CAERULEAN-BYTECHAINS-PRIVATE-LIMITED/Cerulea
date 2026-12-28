use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "mortgage-lien-mgr",
    title: "Mortgage & Lien Manager",
    raw_category: "Real Estate",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Mortgage creation, lien registration, partial release, and satisfaction with bank credential and property title linkage.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["MortgageRecord", "LienEntry"];

pub const ACTIONS: &[&str] = &[
    "register_lien",
    "partial_release",
    "satisfy_lien",
    "active_liens_on_property",
    "anchor_record",
];

/// Represents one verifiable record anchored by mortgage-lien-manager.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for mortgage-lien-manager.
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

/// Builds the Blueprint fragment contributed by mortgage-lien-manager.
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
pub struct LienRecord {
    pub id: String,
    pub property_id: String,
    pub lender_id: String,
    pub secured_amount: u128,
    pub released_amount: u128,
    pub satisfied: bool,
}

/// Stateful mortgage and lien manager tracking encumbrances, partial releases, and satisfactions.
#[derive(Debug, Default)]
pub struct MortgageLienEngine {
    liens: BTreeMap<String, LienRecord>,
}

impl MortgageLienEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn register_lien(
        &mut self,
        id: &str,
        property_id: &str,
        lender_id: &str,
        secured_amount: u128,
    ) -> Result<LienRecord, ModuleError> {
        require_non_empty(id, "id")?;
        require_non_empty(property_id, "property_id")?;
        require_non_empty(lender_id, "lender_id")?;
        require_positive_u128(secured_amount, "secured_amount")?;
        if self.liens.contains_key(id) {
            return Err(ModuleError::AlreadyExists(format!("Lien '{id}' already exists.")));
        }
        let rec = LienRecord {
            id: id.to_string(),
            property_id: property_id.to_string(),
            lender_id: lender_id.to_string(),
            secured_amount,
            released_amount: 0,
            satisfied: false,
        };
        self.liens.insert(id.to_string(), rec.clone());
        Ok(rec)
    }

    pub fn partial_release(&mut self, id: &str, lender_id: &str, amount: u128) -> Result<u128, ModuleError> {
        require_positive_u128(amount, "amount")?;
        let lien = self
            .liens
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Lien '{id}' not found.")))?;
        if lien.lender_id != lender_id {
            return Err(ModuleError::Unauthorized("Only the lender can release a lien.".into()));
        }
        if lien.satisfied {
            return Err(ModuleError::InvalidInput("Lien is already satisfied.".into()));
        }
        let remaining = lien.secured_amount.saturating_sub(lien.released_amount);
        if amount > remaining {
            return Err(ModuleError::InvalidInput("Release amount exceeds remaining lien.".into()));
        }
        lien.released_amount = lien.released_amount.saturating_add(amount);
        if lien.released_amount == lien.secured_amount {
            lien.satisfied = true;
        }
        Ok(lien.secured_amount.saturating_sub(lien.released_amount))
    }

    pub fn satisfy_lien(&mut self, id: &str, lender_id: &str) -> Result<(), ModuleError> {
        let lien = self
            .liens
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Lien '{id}' not found.")))?;
        if lien.lender_id != lender_id {
            return Err(ModuleError::Unauthorized("Only the lender can satisfy a lien.".into()));
        }
        lien.released_amount = lien.secured_amount;
        lien.satisfied = true;
        Ok(())
    }

    pub fn active_liens_on_property(&self, property_id: &str) -> Vec<&LienRecord> {
        self.liens
            .values()
            .filter(|l| l.property_id == property_id && !l.satisfied)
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
    fn engine_tracks_liens_partial_release_and_satisfaction() {
        let mut engine = MortgageLienEngine::new();
        engine.register_lien("l1", "prop-9", "bank-a", 1_000).unwrap();
        assert_eq!(engine.active_liens_on_property("prop-9").len(), 1);
        assert!(engine.partial_release("l1", "bank-b", 200).is_err());
        assert_eq!(engine.partial_release("l1", "bank-a", 400).unwrap(), 600);
        engine.satisfy_lien("l1", "bank-a").unwrap();
        assert!(engine.active_liens_on_property("prop-9").is_empty());
    }
}
