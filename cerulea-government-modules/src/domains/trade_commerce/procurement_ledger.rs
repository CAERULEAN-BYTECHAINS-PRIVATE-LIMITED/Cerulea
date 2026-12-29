use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, GovError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "procurement-ledger",
    title: "Procurement Ledger",
    raw_category: "Trade & Commerce",
    domain: "trade_commerce",
    division: Some("govt"),
    blurb: "RFPs, bids, POs, GRNs with immutable audit logs.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Procurement Ledger"];
pub const ACTIONS: &[&str] = &["open_tender", "submit_bid", "evaluate_tender", "award_lowest"];

pub const TENDER_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "winner", field_type: "string", storage: FieldStorage::OnChain, required: false, unique: false, private: false },
    FieldSchema { name: "awarded_amount", field_type: "integer", storage: FieldStorage::OnChain, required: false, unique: false, private: false },
    FieldSchema { name: "rfp_document", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "vendor_contact", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TenderStatus {
    Open,
    Evaluated,
    Awarded,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Tender {
    pub id: String,
    pub status: TenderStatus,
    pub bids: BTreeMap<String, u128>,
    pub winner: Option<String>,
}

/// Public procurement tender lifecycle: open -> bid -> evaluate -> award lowest compliant bid.
#[derive(Debug, Default)]
pub struct ProcurementLedger {
    tenders: BTreeMap<String, Tender>,
}

impl ProcurementLedger {
    pub fn open_tender(&mut self, id: &str) -> Result<(), GovError> {
        if id.trim().is_empty() {
            return Err(GovError::InvalidInput("tender id required.".into()));
        }
        if self.tenders.contains_key(id) {
            return Err(GovError::AlreadyExists("Tender already exists.".into()));
        }
        self.tenders.insert(
            id.to_string(),
            Tender {
                id: id.to_string(),
                status: TenderStatus::Open,
                bids: BTreeMap::new(),
                winner: None,
            },
        );
        Ok(())
    }

    pub fn submit_bid(&mut self, tender_id: &str, bidder: &str, amount: u128) -> Result<(), GovError> {
        let t = self.tenders.get_mut(tender_id).ok_or_else(|| GovError::NotFound("Tender not found.".into()))?;
        if t.status != TenderStatus::Open {
            return Err(GovError::InvalidInput("Tender is not open.".into()));
        }
        if bidder.trim().is_empty() || amount == 0 {
            return Err(GovError::InvalidInput("bidder and amount > 0 required.".into()));
        }
        t.bids.insert(bidder.to_string(), amount);
        Ok(())
    }

    pub fn evaluate_tender(&mut self, tender_id: &str) -> Result<usize, GovError> {
        let t = self.tenders.get_mut(tender_id).ok_or_else(|| GovError::NotFound("Tender not found.".into()))?;
        if t.status != TenderStatus::Open {
            return Err(GovError::InvalidInput("Tender is not open for evaluation.".into()));
        }
        if t.bids.is_empty() {
            return Err(GovError::NotFound("No bids submitted.".into()));
        }
        t.status = TenderStatus::Evaluated;
        Ok(t.bids.len())
    }

    pub fn award_lowest(&mut self, tender_id: &str) -> Result<String, GovError> {
        let t = self.tenders.get_mut(tender_id).ok_or_else(|| GovError::NotFound("Tender not found.".into()))?;
        if t.status == TenderStatus::Awarded {
            return Err(GovError::AlreadyExists("Tender already awarded.".into()));
        }
        let (winner, _) = t
            .bids
            .iter()
            .min_by_key(|(_, &amt)| amt)
            .ok_or_else(|| GovError::NotFound("No bids submitted.".into()))?;
        let win_id = winner.clone();
        t.winner = Some(win_id.clone());
        t.status = TenderStatus::Awarded;
        Ok(win_id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn runs_tender_evaluates_and_awards_lowest_bid() {
        let mut p = ProcurementLedger::default();
        p.open_tender("T-2026").unwrap();
        p.submit_bid("T-2026", "vendor_a", 500_000).unwrap();
        p.submit_bid("T-2026", "vendor_b", 420_000).unwrap();
        assert_eq!(p.evaluate_tender("T-2026").unwrap(), 2);
        assert_eq!(p.award_lowest("T-2026").unwrap(), "vendor_b");
        assert!(p.submit_bid("T-2026", "vendor_c", 100_000).is_err());
    }

    #[test]
    fn routes_winner_on_chain_and_vendor_contact_to_db() {
        let mut values = BTreeMap::new();
        values.insert("winner".into(), "vendor_b".into());
        values.insert("vendor_contact".into(), "bid@vendor.example".into());
        let (on_chain, db) = route_storage(TENDER_SCHEMA, &values);
        assert_eq!(on_chain.get("winner").map(String::as_str), Some("vendor_b"));
        assert!(!on_chain.contains_key("vendor_contact"));
        assert_eq!(db.get("winner").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert_eq!(db.get("vendor_contact").map(String::as_str), Some("bid@vendor.example"));
    }
}
