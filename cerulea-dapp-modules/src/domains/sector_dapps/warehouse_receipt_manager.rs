use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "warehouse-receipt-mgr",
    title: "Warehouse Receipt Manager",
    raw_category: "Supply Chain",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Digitise, issue, transfer, and retire negotiable warehouse receipts with WDRA-compliant commodity grade, quantity, and custodian verification.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["WarehouseReceipt", "CustodianCheck"];

pub const ACTIONS: &[&str] = &[
    "issue_receipt",
    "transfer_receipt",
    "release_partial",
    "get_receipt",
    "anchor_record",
];

/// Represents one verifiable record anchored by warehouse-receipt-manager.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for warehouse-receipt-manager.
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

/// Builds the Blueprint fragment contributed by warehouse-receipt-manager.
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
pub struct WarehouseReceipt {
    pub id: String,
    pub commodity: String,
    pub grade: String,
    pub custodian: String,
    pub holder: String,
    pub quantity: u128,
    pub retired: bool,
}

/// Stateful WDRA negotiable warehouse receipt ledger supporting transfers and partial releases.
#[derive(Debug, Default)]
pub struct WarehouseReceiptEngine {
    receipts: BTreeMap<String, WarehouseReceipt>,
}

impl WarehouseReceiptEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn issue_receipt(
        &mut self,
        id: &str,
        commodity: &str,
        grade: &str,
        custodian: &str,
        holder: &str,
        quantity: u128,
    ) -> Result<WarehouseReceipt, ModuleError> {
        require_non_empty(id, "id")?;
        require_non_empty(commodity, "commodity")?;
        require_non_empty(grade, "grade")?;
        require_non_empty(custodian, "custodian")?;
        require_non_empty(holder, "holder")?;
        require_positive_u128(quantity, "quantity")?;
        if self.receipts.contains_key(id) {
            return Err(ModuleError::AlreadyExists(format!("Receipt '{id}' already exists.")));
        }
        let rec = WarehouseReceipt {
            id: id.to_string(),
            commodity: commodity.to_string(),
            grade: grade.to_string(),
            custodian: custodian.to_string(),
            holder: holder.to_string(),
            quantity,
            retired: false,
        };
        self.receipts.insert(id.to_string(), rec.clone());
        Ok(rec)
    }

    pub fn transfer_receipt(&mut self, id: &str, from: &str, to: &str) -> Result<(), ModuleError> {
        require_non_empty(to, "to")?;
        let r = self
            .receipts
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Receipt '{id}' not found.")))?;
        if r.retired {
            return Err(ModuleError::InvalidInput("Retired receipt cannot be transferred.".into()));
        }
        if r.holder != from {
            return Err(ModuleError::Unauthorized("Only the current holder can transfer.".into()));
        }
        r.holder = to.to_string();
        Ok(())
    }

    pub fn release_partial(&mut self, id: &str, holder: &str, amount: u128) -> Result<u128, ModuleError> {
        require_positive_u128(amount, "amount")?;
        let r = self
            .receipts
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Receipt '{id}' not found.")))?;
        if r.retired {
            return Err(ModuleError::InvalidInput("Receipt is already retired.".into()));
        }
        if r.holder != holder {
            return Err(ModuleError::Unauthorized("Only the holder can release stock.".into()));
        }
        if amount > r.quantity {
            return Err(ModuleError::InsufficientBalance { available: r.quantity, required: amount });
        }
        r.quantity -= amount;
        if r.quantity == 0 {
            r.retired = true;
        }
        Ok(r.quantity)
    }

    pub fn get_receipt(&self, id: &str) -> Option<&WarehouseReceipt> {
        self.receipts.get(id)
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
    fn engine_handles_receipt_transfer_and_partial_release() {
        let mut engine = WarehouseReceiptEngine::new();
        engine.issue_receipt("wr-1", "Wheat", "Grade-A", "wh-1", "farmer", 1_000).unwrap();
        engine.transfer_receipt("wr-1", "farmer", "bank").unwrap();
        assert_eq!(engine.release_partial("wr-1", "bank", 400).unwrap(), 600);
        assert_eq!(engine.release_partial("wr-1", "bank", 600).unwrap(), 0);
        assert!(engine.get_receipt("wr-1").unwrap().retired);
        assert!(engine.transfer_receipt("wr-1", "bank", "buyer").is_err());
    }
}
