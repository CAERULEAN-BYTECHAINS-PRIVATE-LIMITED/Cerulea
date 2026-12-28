use std::collections::BTreeMap;

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "court-filing-registry",
    title: "Court Filing & Case Registry",
    raw_category: "Government",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Structured case record management with filing sequence, party credentials, document anchoring, and judgment versioning.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["CaseRecord", "FilingEntry"];

pub const ACTIONS: &[&str] = &[
    "open_case",
    "submit_filing",
    "record_judgment",
    "filings_for_case",
    "get_case",
    "anchor_record",
];

/// Represents one verifiable record anchored by court-filing-case-registry.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for court-filing-case-registry.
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

/// Builds the Blueprint fragment contributed by court-filing-case-registry.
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
pub enum CaseStatus {
    Open,
    Adjudicated,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FilingEntry {
    pub seq: u64,
    pub filer_id: String,
    pub filing_type: String,
    pub document_hash: String,
    pub filed_at: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CaseRecord {
    pub case_number: String,
    pub court_type: String,
    pub judge_id: String,
    pub status: CaseStatus,
    pub judgment_version: u32,
    pub judgment_hash: Option<String>,
    pub filings: Vec<FilingEntry>,
    pub opened_at: u64,
}

/// Stateful court filing and case registry with sequential filings and versioned judgments.
#[derive(Debug, Default)]
pub struct CourtFilingRegistryEngine {
    cases: BTreeMap<String, CaseRecord>,
}

impl CourtFilingRegistryEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn open_case(
        &mut self,
        case_number: &str,
        court_type: &str,
        judge_id: &str,
        now: u64,
    ) -> Result<CaseRecord, ModuleError> {
        require_non_empty(case_number, "case_number")?;
        require_non_empty(court_type, "court_type")?;
        require_non_empty(judge_id, "judge_id")?;
        if self.cases.contains_key(case_number) {
            return Err(ModuleError::AlreadyExists(format!("Case '{case_number}' already exists.")));
        }
        let rec = CaseRecord {
            case_number: case_number.to_string(),
            court_type: court_type.to_string(),
            judge_id: judge_id.to_string(),
            status: CaseStatus::Open,
            judgment_version: 0,
            judgment_hash: None,
            filings: Vec::new(),
            opened_at: now,
        };
        self.cases.insert(case_number.to_string(), rec.clone());
        Ok(rec)
    }

    pub fn submit_filing(
        &mut self,
        case_number: &str,
        filer_id: &str,
        filing_type: &str,
        document: &[u8],
        now: u64,
    ) -> Result<FilingEntry, ModuleError> {
        require_non_empty(filer_id, "filer_id")?;
        require_non_empty(filing_type, "filing_type")?;
        if document.is_empty() {
            return Err(ModuleError::InvalidInput("Filing document bytes are required.".into()));
        }
        let rec = self
            .cases
            .get_mut(case_number)
            .ok_or_else(|| ModuleError::NotFound(format!("Case '{case_number}' not found.")))?;
        let seq = (rec.filings.len() as u64) + 1;
        let entry = FilingEntry {
            seq,
            filer_id: filer_id.to_string(),
            filing_type: filing_type.to_string(),
            document_hash: sha256_hex(document),
            filed_at: now,
        };
        rec.filings.push(entry.clone());
        Ok(entry)
    }

    pub fn record_judgment(
        &mut self,
        case_number: &str,
        caller_id: &str,
        judgment: &[u8],
    ) -> Result<(u32, String), ModuleError> {
        if judgment.is_empty() {
            return Err(ModuleError::InvalidInput("Judgment document bytes are required.".into()));
        }
        let rec = self
            .cases
            .get_mut(case_number)
            .ok_or_else(|| ModuleError::NotFound(format!("Case '{case_number}' not found.")))?;
        if rec.judge_id != caller_id {
            return Err(ModuleError::Unauthorized("Only the assigned judge can record a judgment.".into()));
        }
        let hash = sha256_hex(judgment);
        rec.judgment_version += 1;
        rec.judgment_hash = Some(hash.clone());
        rec.status = CaseStatus::Adjudicated;
        Ok((rec.judgment_version, hash))
    }

    pub fn filings_for_case(&self, case_number: &str) -> Option<&[FilingEntry]> {
        self.cases.get(case_number).map(|c| c.filings.as_slice())
    }

    pub fn get_case(&self, case_number: &str) -> Option<&CaseRecord> {
        self.cases.get(case_number)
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
    fn engine_sequences_filings_and_versions_judgments() {
        let mut engine = CourtFilingRegistryEngine::new();
        engine.open_case("CASE-2026-01", "District", "judge-1", 10).unwrap();
        let f1 = engine.submit_filing("CASE-2026-01", "counsel-a", "petition", b"doc1", 11).unwrap();
        assert_eq!(f1.seq, 1);
        assert!(engine.record_judgment("CASE-2026-01", "counsel-a", b"bad").is_err());
        let (ver, hash) = engine.record_judgment("CASE-2026-01", "judge-1", b"final order").unwrap();
        assert_eq!(ver, 1);
        assert_eq!(hash.len(), 64);
        assert_eq!(engine.get_case("CASE-2026-01").unwrap().status, CaseStatus::Adjudicated);
    }
}
