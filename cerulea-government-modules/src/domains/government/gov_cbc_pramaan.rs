use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "gov-cbc-pramaan",
    title: "CBC-PRAMAAN Procurement Rules",
    raw_category: "Government",
    domain: "government",
    division: None,
    blurb: "CBC-PRAMAAN Procurement Rules for sovereign Government deployments.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

use crate::types::GovError;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProcurementAttestation {
    pub tender_id: String,
    pub vendor: String,
    pub local_content_bps: u16,
    pub doc_hash: String,
    pub verified: bool,
}

/// CBC-PRAMAAN compliance attestation engine verifying Make-in-India local content thresholds.
#[derive(Debug, Default)]
pub struct CbcPramaanEngine {
    min_local_content_bps: u16,
    attestations: BTreeMap<String, ProcurementAttestation>,
}

impl CbcPramaanEngine {
    pub fn new(min_local_content_bps: u16) -> Result<Self, GovError> {
        if min_local_content_bps > 10_000 {
            return Err(GovError::InvalidInput("min_local_content_bps must be 0..=10000.".into()));
        }
        Ok(Self { min_local_content_bps, attestations: BTreeMap::new() })
    }

    pub fn submit(&mut self, tender_id: &str, vendor: &str, local_content_bps: u16, doc_hash: &str) -> Result<bool, GovError> {
        if tender_id.trim().is_empty() || vendor.trim().is_empty() || doc_hash.trim().is_empty() {
            return Err(GovError::InvalidInput("tender_id, vendor, and doc_hash are required.".into()));
        }
        if local_content_bps > 10_000 {
            return Err(GovError::InvalidInput("local_content_bps must be 0..=10000.".into()));
        }
        let verified = local_content_bps >= self.min_local_content_bps;
        self.attestations.insert(tender_id.to_string(), ProcurementAttestation {
            tender_id: tender_id.to_string(),
            vendor: vendor.to_string(),
            local_content_bps,
            doc_hash: doc_hash.to_string(),
            verified,
        });
        Ok(verified)
    }

    pub fn is_compliant(&self, tender_id: &str) -> bool {
        self.attestations.get(tender_id).map(|a| a.verified).unwrap_or(false)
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
    fn enforces_make_in_india_local_content_threshold() {
        let mut eng = CbcPramaanEngine::new(5_000).unwrap();
        assert!(!eng.submit("t1", "v1", 4_000, "0xh1").unwrap());
        assert!(!eng.is_compliant("t1"));
        assert!(eng.submit("t2", "v2", 6_500, "0xh2").unwrap());
        assert!(eng.is_compliant("t2"));
    }
}
