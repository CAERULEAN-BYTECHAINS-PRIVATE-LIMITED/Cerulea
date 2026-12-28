use std::collections::BTreeMap;

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "bom-ledger",
    title: "Bill of Materials Ledger",
    raw_category: "Supply Chain",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Hierarchical component tree with version control, revision anchoring, and cross-reference to supplier and serial number records.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["BomRevision", "ComponentNode"];

pub const ACTIONS: &[&str] = &[
    "create_revision",
    "add_component",
    "freeze_revision",
    "components_for",
    "anchor_record",
];

/// Represents one verifiable record anchored by bill-of-materials-ledger.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for bill-of-materials-ledger.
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

/// Builds the Blueprint fragment contributed by bill-of-materials-ledger.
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
pub struct ComponentNode {
    pub part_number: String,
    pub parent_part: Option<String>,
    pub supplier_id: String,
    pub quantity: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BomRevision {
    pub revision_id: String,
    pub product_sku: String,
    pub version: u32,
    pub components: Vec<ComponentNode>,
    pub frozen: bool,
    pub revision_hash: Option<String>,
    pub created_at: u64,
}

/// Stateful hierarchical Bill of Materials ledger with versioned revisions and SHA-256 freezing.
#[derive(Debug, Default)]
pub struct BomLedgerEngine {
    revisions: BTreeMap<String, BomRevision>,
}

impl BomLedgerEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn create_revision(
        &mut self,
        revision_id: &str,
        product_sku: &str,
        version: u32,
        now: u64,
    ) -> Result<BomRevision, ModuleError> {
        require_non_empty(revision_id, "revision_id")?;
        require_non_empty(product_sku, "product_sku")?;
        if version == 0 {
            return Err(ModuleError::InvalidInput("Version must be >= 1.".into()));
        }
        if self.revisions.contains_key(revision_id) {
            return Err(ModuleError::AlreadyExists(format!("Revision '{revision_id}' already exists.")));
        }
        let rev = BomRevision {
            revision_id: revision_id.to_string(),
            product_sku: product_sku.to_string(),
            version,
            components: Vec::new(),
            frozen: false,
            revision_hash: None,
            created_at: now,
        };
        self.revisions.insert(revision_id.to_string(), rev.clone());
        Ok(rev)
    }

    pub fn add_component(&mut self, revision_id: &str, node: ComponentNode) -> Result<(), ModuleError> {
        require_non_empty(&node.part_number, "part_number")?;
        require_non_empty(&node.supplier_id, "supplier_id")?;
        if node.quantity == 0 {
            return Err(ModuleError::InvalidInput("Component quantity must be positive.".into()));
        }
        let rev = self
            .revisions
            .get_mut(revision_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Revision '{revision_id}' not found.")))?;
        if rev.frozen {
            return Err(ModuleError::InvalidInput("Cannot modify a frozen BOM revision.".into()));
        }
        if let Some(ref parent) = node.parent_part {
            if !rev.components.iter().any(|c| &c.part_number == parent) {
                return Err(ModuleError::NotFound(format!("Parent part '{parent}' not in revision.")));
            }
        }
        rev.components.push(node);
        Ok(())
    }

    pub fn freeze_revision(&mut self, revision_id: &str) -> Result<String, ModuleError> {
        let rev = self
            .revisions
            .get_mut(revision_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Revision '{revision_id}' not found.")))?;
        if rev.frozen {
            return Err(ModuleError::InvalidInput("Revision is already frozen.".into()));
        }
        if rev.components.is_empty() {
            return Err(ModuleError::InvalidInput("Cannot freeze an empty BOM revision.".into()));
        }
        let mut canonical = format!("{}|{}|v{}", rev.revision_id, rev.product_sku, rev.version);
        for c in &rev.components {
            canonical.push_str(&format!(
                "|{}:{}:{}:{}",
                c.part_number,
                c.parent_part.as_deref().unwrap_or("root"),
                c.supplier_id,
                c.quantity
            ));
        }
        let hash = sha256_hex(canonical.as_bytes());
        rev.revision_hash = Some(hash.clone());
        rev.frozen = true;
        Ok(hash)
    }

    pub fn components_for(&self, revision_id: &str) -> Option<&[ComponentNode]> {
        self.revisions.get(revision_id).map(|r| r.components.as_slice())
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
    fn engine_builds_tree_and_freezes_revision() {
        let mut engine = BomLedgerEngine::new();
        engine.create_revision("rev-1", "SKU-100", 1, 10).unwrap();
        engine
            .add_component(
                "rev-1",
                ComponentNode { part_number: "CHASSIS".into(), parent_part: None, supplier_id: "sup-a".into(), quantity: 1 },
            )
            .unwrap();
        assert!(engine
            .add_component(
                "rev-1",
                ComponentNode { part_number: "BOLT".into(), parent_part: Some("MISSING".into()), supplier_id: "sup-b".into(), quantity: 4 },
            )
            .is_err());
        engine
            .add_component(
                "rev-1",
                ComponentNode { part_number: "BOLT".into(), parent_part: Some("CHASSIS".into()), supplier_id: "sup-b".into(), quantity: 4 },
            )
            .unwrap();
        let hash = engine.freeze_revision("rev-1").unwrap();
        assert_eq!(hash.len(), 64);
        assert!(engine
            .add_component(
                "rev-1",
                ComponentNode { part_number: "LATE".into(), parent_part: None, supplier_id: "sup-c".into(), quantity: 1 },
            )
            .is_err());
        assert_eq!(engine.components_for("rev-1").unwrap().len(), 2);
    }
}
