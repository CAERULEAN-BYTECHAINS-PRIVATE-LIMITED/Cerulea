use std::collections::BTreeMap;

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "esg-reporting-ledger",
    title: "ESG Reporting Ledger",
    raw_category: "Energy & Environment",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Structured ESG data collection across Scope 1, 2, and 3 emissions with third-party verifier sign-off and BRSR-compatible report generation.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["EmissionRecord", "VerifierSignoff"];

pub const ACTIONS: &[&str] = &[
    "record_emission",
    "sign_off",
    "total_by_scope",
    "report_hash",
    "anchor_record",
];

/// Represents one verifiable record anchored by esg-reporting-ledger.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for esg-reporting-ledger.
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

/// Builds the Blueprint fragment contributed by esg-reporting-ledger.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum EmissionScope {
    Scope1,
    Scope2,
    Scope3,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EmissionRecord {
    pub id: String,
    pub period: String,
    pub scope: EmissionScope,
    pub kg_co2e: u128,
    pub verified_by: Option<String>,
    pub recorded_at: u64,
}

/// Stateful Scope 1/2/3 ESG emissions ledger with third-party verifier sign-off and BRSR report hashing.
#[derive(Debug, Default)]
pub struct EsgReportingEngine {
    records: BTreeMap<String, EmissionRecord>,
}

impl EsgReportingEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn record_emission(
        &mut self,
        id: &str,
        period: &str,
        scope: EmissionScope,
        kg_co2e: u128,
        now: u64,
    ) -> Result<EmissionRecord, ModuleError> {
        require_non_empty(id, "id")?;
        require_non_empty(period, "period")?;
        if self.records.contains_key(id) {
            return Err(ModuleError::AlreadyExists(format!("Emission record '{id}' already exists.")));
        }
        let rec = EmissionRecord {
            id: id.to_string(),
            period: period.to_string(),
            scope,
            kg_co2e,
            verified_by: None,
            recorded_at: now,
        };
        self.records.insert(id.to_string(), rec.clone());
        Ok(rec)
    }

    pub fn sign_off(&mut self, id: &str, verifier_id: &str) -> Result<(), ModuleError> {
        require_non_empty(verifier_id, "verifier_id")?;
        let rec = self
            .records
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Emission record '{id}' not found.")))?;
        if rec.verified_by.is_some() {
            return Err(ModuleError::InvalidInput("Emission record is already verified.".into()));
        }
        rec.verified_by = Some(verifier_id.to_string());
        Ok(())
    }

    pub fn total_by_scope(&self, period: &str, scope: EmissionScope) -> u128 {
        self.records
            .values()
            .filter(|r| r.period == period && r.scope == scope)
            .map(|r| r.kg_co2e)
            .fold(0u128, u128::saturating_add)
    }

    pub fn report_hash(&self, period: &str) -> String {
        let mut canonical = format!("BRSR|{period}");
        for r in self.records.values().filter(|r| r.period == period) {
            canonical.push_str(&format!(
                "|{}:{:?}:{}:{}",
                r.id,
                r.scope,
                r.kg_co2e,
                r.verified_by.as_deref().unwrap_or("unverified")
            ));
        }
        sha256_hex(canonical.as_bytes())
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
    fn engine_aggregates_scopes_and_hashes_report() {
        let mut engine = EsgReportingEngine::new();
        engine.record_emission("e1", "2026-Q4", EmissionScope::Scope1, 1_200, 10).unwrap();
        engine.record_emission("e2", "2026-Q4", EmissionScope::Scope1, 800, 11).unwrap();
        engine.sign_off("e1", "auditor-1").unwrap();
        assert!(engine.sign_off("e1", "auditor-2").is_err());
        assert_eq!(engine.total_by_scope("2026-Q4", EmissionScope::Scope1), 2_000);
        assert_eq!(engine.report_hash("2026-Q4").len(), 64);
    }
}
