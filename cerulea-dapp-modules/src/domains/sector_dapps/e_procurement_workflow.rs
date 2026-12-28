use std::collections::BTreeMap;

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "eprocurement-workflow",
    title: "e-Procurement Workflow",
    raw_category: "Government",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "End-to-end tender lifecycle: notice publication, bid submission, evaluation, award, and contract execution with full audit trail.",
    depends_on: &[],
    entity_preset_count: 3,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["Tender", "BidSubmission", "AwardRecord"];

pub const ACTIONS: &[&str] = &[
    "publish_tender",
    "submit_bid",
    "reveal_bid",
    "award_tender",
    "get_tender",
    "anchor_record",
];

/// Represents one verifiable record anchored by e-procurement-workflow.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for e-procurement-workflow.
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

/// Builds the Blueprint fragment contributed by e-procurement-workflow.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TenderStatus {
    Open,
    Awarded,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BidSubmission {
    pub bidder_id: String,
    pub commitment_hash: String,
    pub revealed_amount: Option<u128>,
    pub submitted_at: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Tender {
    pub id: String,
    pub issuer_id: String,
    pub budget: u128,
    pub deadline: u64,
    pub status: TenderStatus,
    pub bids: BTreeMap<String, BidSubmission>,
    pub winner: Option<String>,
    pub winning_amount: Option<u128>,
}

/// Stateful e-procurement engine implementing commit-reveal sealed bidding and award audit trail.
#[derive(Debug, Default)]
pub struct EProcurementEngine {
    tenders: BTreeMap<String, Tender>,
}

impl EProcurementEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn publish_tender(
        &mut self,
        id: &str,
        issuer_id: &str,
        budget: u128,
        deadline: u64,
    ) -> Result<Tender, ModuleError> {
        require_non_empty(id, "id")?;
        require_non_empty(issuer_id, "issuer_id")?;
        require_positive_u128(budget, "budget")?;
        if self.tenders.contains_key(id) {
            return Err(ModuleError::AlreadyExists(format!("Tender '{id}' already exists.")));
        }
        let tender = Tender {
            id: id.to_string(),
            issuer_id: issuer_id.to_string(),
            budget,
            deadline,
            status: TenderStatus::Open,
            bids: BTreeMap::new(),
            winner: None,
            winning_amount: None,
        };
        self.tenders.insert(id.to_string(), tender.clone());
        Ok(tender)
    }

    pub fn submit_bid(
        &mut self,
        tender_id: &str,
        bidder_id: &str,
        commitment_hash: &str,
        now: u64,
    ) -> Result<(), ModuleError> {
        require_non_empty(bidder_id, "bidder_id")?;
        require_non_empty(commitment_hash, "commitment_hash")?;
        let tender = self
            .tenders
            .get_mut(tender_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Tender '{tender_id}' not found.")))?;
        if tender.status != TenderStatus::Open || now > tender.deadline {
            return Err(ModuleError::InvalidInput("Tender is closed for bidding.".into()));
        }
        if tender.bids.contains_key(bidder_id) {
            return Err(ModuleError::AlreadyExists("Bidder already submitted a bid.".into()));
        }
        tender.bids.insert(
            bidder_id.to_string(),
            BidSubmission {
                bidder_id: bidder_id.to_string(),
                commitment_hash: commitment_hash.to_string(),
                revealed_amount: None,
                submitted_at: now,
            },
        );
        Ok(())
    }

    pub fn reveal_bid(
        &mut self,
        tender_id: &str,
        bidder_id: &str,
        amount: u128,
        salt: &str,
    ) -> Result<(), ModuleError> {
        require_positive_u128(amount, "amount")?;
        let tender = self
            .tenders
            .get_mut(tender_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Tender '{tender_id}' not found.")))?;
        let bid = tender
            .bids
            .get_mut(bidder_id)
            .ok_or_else(|| ModuleError::NotFound("Bid not found.".into()))?;
        let expected = sha256_hex(format!("{bidder_id}:{amount}:{salt}").as_bytes());
        if !bid.commitment_hash.eq_ignore_ascii_case(&expected) {
            return Err(ModuleError::InvalidInput("Bid reveal does not match commitment hash.".into()));
        }
        bid.revealed_amount = Some(amount);
        Ok(())
    }

    pub fn award_tender(&mut self, tender_id: &str, issuer_id: &str) -> Result<(String, u128), ModuleError> {
        let tender = self
            .tenders
            .get_mut(tender_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Tender '{tender_id}' not found.")))?;
        if tender.issuer_id != issuer_id {
            return Err(ModuleError::Unauthorized("Only the tender issuer can award.".into()));
        }
        if tender.status == TenderStatus::Awarded {
            return Err(ModuleError::InvalidInput("Tender is already awarded.".into()));
        }
        let best = tender
            .bids
            .values()
            .filter_map(|b| b.revealed_amount.filter(|&a| a <= tender.budget).map(|a| (b.bidder_id.clone(), a)))
            .min_by_key(|(_, amt)| *amt)
            .ok_or_else(|| ModuleError::NotFound("No eligible revealed bids within budget.".into()))?;
        tender.winner = Some(best.0.clone());
        tender.winning_amount = Some(best.1);
        tender.status = TenderStatus::Awarded;
        Ok(best)
    }

    pub fn get_tender(&self, tender_id: &str) -> Option<&Tender> {
        self.tenders.get(tender_id)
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
    fn engine_runs_sealed_bid_commit_reveal_and_award() {
        let mut engine = EProcurementEngine::new();
        engine.publish_tender("t1", "dept-1", 10_000, 100).unwrap();
        let c1 = sha256_hex(b"vendor-a:8500:s1");
        let c2 = sha256_hex(b"vendor-b:7200:s2");
        engine.submit_bid("t1", "vendor-a", &c1, 50).unwrap();
        engine.submit_bid("t1", "vendor-b", &c2, 60).unwrap();
        assert!(engine.reveal_bid("t1", "vendor-a", 8_000, "s1").is_err());
        engine.reveal_bid("t1", "vendor-a", 8_500, "s1").unwrap();
        engine.reveal_bid("t1", "vendor-b", 7_200, "s2").unwrap();
        assert_eq!(engine.award_tender("t1", "dept-1").unwrap(), ("vendor-b".into(), 7_200));
    }
}
