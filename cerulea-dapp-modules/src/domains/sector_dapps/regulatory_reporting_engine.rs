use std::collections::BTreeMap;

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "regulatory-reporting",
    title: "Regulatory Reporting Engine",
    raw_category: "Compliance",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Generate structured regulatory filings (RBI, SEBI, IRDAI, GSTN) from on-chain data with submission receipt anchoring.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["RegulatoryFiling", "SubmissionReceipt"];

pub const ACTIONS: &[&str] = &[
    "prepare_filing",
    "submit_filing",
    "verify_receipt",
    "get_filing",
    "anchor_record",
];

/// Represents one verifiable record anchored by regulatory-reporting-engine.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for regulatory-reporting-engine.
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

/// Builds the Blueprint fragment contributed by regulatory-reporting-engine.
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
pub struct RegulatoryFiling {
    pub filing_id: String,
    pub regulator: String,
    pub period: String,
    pub payload_hash: String,
    pub receipt_hash: Option<String>,
    pub submitted_at: Option<u64>,
}

/// Stateful regulatory filing engine for RBI/SEBI/IRDAI/GSTN submissions and receipt verification.
#[derive(Debug, Default)]
pub struct RegulatoryReportingEngine {
    filings: BTreeMap<String, RegulatoryFiling>,
}

impl RegulatoryReportingEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn prepare_filing(
        &mut self,
        filing_id: &str,
        regulator: &str,
        period: &str,
        payload: &[u8],
    ) -> Result<RegulatoryFiling, ModuleError> {
        require_non_empty(filing_id, "filing_id")?;
        require_non_empty(regulator, "regulator")?;
        require_non_empty(period, "period")?;
        if payload.is_empty() {
            return Err(ModuleError::InvalidInput("Filing payload bytes are required.".into()));
        }
        if self.filings.contains_key(filing_id) {
            return Err(ModuleError::AlreadyExists(format!("Filing '{filing_id}' already exists.")));
        }
        let f = RegulatoryFiling {
            filing_id: filing_id.to_string(),
            regulator: regulator.to_ascii_uppercase(),
            period: period.to_string(),
            payload_hash: sha256_hex(payload),
            receipt_hash: None,
            submitted_at: None,
        };
        self.filings.insert(filing_id.to_string(), f.clone());
        Ok(f)
    }

    pub fn submit_filing(&mut self, filing_id: &str, now: u64) -> Result<String, ModuleError> {
        let f = self
            .filings
            .get_mut(filing_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Filing '{filing_id}' not found.")))?;
        if f.receipt_hash.is_some() {
            return Err(ModuleError::InvalidInput("Filing already submitted.".into()));
        }
        let receipt = sha256_hex(format!("{}|{}|{}|{}", f.filing_id, f.regulator, f.payload_hash, now).as_bytes());
        f.receipt_hash = Some(receipt.clone());
        f.submitted_at = Some(now);
        Ok(receipt)
    }

    pub fn verify_receipt(&self, filing_id: &str, expected_receipt: &str) -> Result<bool, ModuleError> {
        let f = self
            .filings
            .get(filing_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Filing '{filing_id}' not found.")))?;
        Ok(f.receipt_hash
            .as_deref()
            .map(|r| r.eq_ignore_ascii_case(expected_receipt.trim()))
            .unwrap_or(false))
    }

    pub fn get_filing(&self, filing_id: &str) -> Option<&RegulatoryFiling> {
        self.filings.get(filing_id)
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
    fn engine_prepares_submits_and_verifies_filing_receipts() {
        let mut engine = RegulatoryReportingEngine::new();
        engine.prepare_filing("f1", "rbi", "2026-Q4", b"{}").unwrap();
        let receipt = engine.submit_filing("f1", 200).unwrap();
        assert!(engine.verify_receipt("f1", &receipt).unwrap());
        assert!(!engine.verify_receipt("f1", "bad-hash").unwrap());
        assert!(engine.submit_filing("f1", 201).is_err());
    }
}
