use std::collections::BTreeMap;

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "biodiversity-credits",
    title: "Biodiversity Credit Registry",
    raw_category: "Energy & Environment",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Issue, transfer, and retire biodiversity credits for verified land conservation and ecosystem restoration with satellite evidence anchoring.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["BiodiversityCredit", "RetirementEvent"];

pub const ACTIONS: &[&str] = &[
    "issue_batch",
    "transfer_credits",
    "retire_credits",
    "get_batch",
    "balance_of",
    "anchor_record",
];

/// Represents one verifiable record anchored by biodiversity-credit-registry.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for biodiversity-credit-registry.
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

/// Builds the Blueprint fragment contributed by biodiversity-credit-registry.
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
pub struct BiodiversityBatch {
    pub batch_id: String,
    pub project_id: String,
    pub methodology: String,
    pub total_issued: u128,
    pub total_retired: u128,
    pub satellite_evidence_hash: String,
    pub balances: BTreeMap<String, u128>,
    pub issued_at: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RetirementCertificate {
    pub certificate_id: String,
    pub batch_id: String,
    pub holder: String,
    pub amount: u128,
    pub beneficiary: String,
    pub proof_hash: String,
    pub retired_at: u64,
}

/// Stateful biodiversity credit registry enforcing satellite evidence anchoring, transfers, and permanent retirements.
#[derive(Debug, Default)]
pub struct BiodiversityCreditEngine {
    batches: BTreeMap<String, BiodiversityBatch>,
    retirements: Vec<RetirementCertificate>,
}

impl BiodiversityCreditEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn issue_batch(
        &mut self,
        batch_id: &str,
        project_id: &str,
        methodology: &str,
        issuer: &str,
        amount: u128,
        satellite_evidence: &[u8],
        now: u64,
    ) -> Result<BiodiversityBatch, ModuleError> {
        require_non_empty(batch_id, "batch_id")?;
        require_non_empty(project_id, "project_id")?;
        require_non_empty(methodology, "methodology")?;
        require_non_empty(issuer, "issuer")?;
        require_positive_u128(amount, "amount")?;
        if satellite_evidence.is_empty() {
            return Err(ModuleError::InvalidInput("Satellite evidence payload is required.".into()));
        }
        if self.batches.contains_key(batch_id) {
            return Err(ModuleError::AlreadyExists(format!("Batch '{batch_id}' already exists.")));
        }
        let mut balances = BTreeMap::new();
        balances.insert(issuer.to_string(), amount);
        let batch = BiodiversityBatch {
            batch_id: batch_id.to_string(),
            project_id: project_id.to_string(),
            methodology: methodology.to_string(),
            total_issued: amount,
            total_retired: 0,
            satellite_evidence_hash: sha256_hex(satellite_evidence),
            balances,
            issued_at: now,
        };
        self.batches.insert(batch_id.to_string(), batch.clone());
        Ok(batch)
    }

    pub fn transfer_credits(
        &mut self,
        batch_id: &str,
        from: &str,
        to: &str,
        amount: u128,
    ) -> Result<(), ModuleError> {
        require_non_empty(to, "to")?;
        require_positive_u128(amount, "amount")?;
        let batch = self
            .batches
            .get_mut(batch_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Batch '{batch_id}' not found.")))?;
        let from_bal = batch.balances.get(from).copied().unwrap_or(0);
        if from_bal < amount {
            return Err(ModuleError::InsufficientBalance { available: from_bal, required: amount });
        }
        batch.balances.insert(from.to_string(), from_bal - amount);
        *batch.balances.entry(to.to_string()).or_insert(0) += amount;
        Ok(())
    }

    pub fn retire_credits(
        &mut self,
        batch_id: &str,
        holder: &str,
        amount: u128,
        beneficiary: &str,
        now: u64,
    ) -> Result<RetirementCertificate, ModuleError> {
        require_non_empty(beneficiary, "beneficiary")?;
        require_positive_u128(amount, "amount")?;
        let batch = self
            .batches
            .get_mut(batch_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Batch '{batch_id}' not found.")))?;
        let bal = batch.balances.get(holder).copied().unwrap_or(0);
        if bal < amount {
            return Err(ModuleError::InsufficientBalance { available: bal, required: amount });
        }
        batch.balances.insert(holder.to_string(), bal - amount);
        batch.total_retired = batch.total_retired.saturating_add(amount);
        let cert_id = format!("ret-{}-{}", batch_id, self.retirements.len() + 1);
        let proof_hash = sha256_hex(format!("{cert_id}|{holder}|{amount}|{beneficiary}|{now}").as_bytes());
        let cert = RetirementCertificate {
            certificate_id: cert_id,
            batch_id: batch_id.to_string(),
            holder: holder.to_string(),
            amount,
            beneficiary: beneficiary.to_string(),
            proof_hash,
            retired_at: now,
        };
        self.retirements.push(cert.clone());
        Ok(cert)
    }

    pub fn get_batch(&self, batch_id: &str) -> Option<&BiodiversityBatch> {
        self.batches.get(batch_id)
    }

    pub fn balance_of(&self, batch_id: &str, account: &str) -> u128 {
        self.batches
            .get(batch_id)
            .and_then(|b| b.balances.get(account).copied())
            .unwrap_or(0)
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
    fn engine_issues_transfers_and_retires_credits() {
        let mut engine = BiodiversityCreditEngine::new();
        engine.issue_batch("b1", "proj-1", "VM0007", "issuer", 1_000, b"sat-tile-bytes", 10).unwrap();
        engine.transfer_credits("b1", "issuer", "buyer", 400).unwrap();
        assert_eq!(engine.balance_of("b1", "buyer"), 400);
        assert!(engine.transfer_credits("b1", "buyer", "other", 500).is_err());
        let cert = engine.retire_credits("b1", "buyer", 250, "Corp Inc", 20).unwrap();
        assert_eq!(cert.proof_hash.len(), 64);
        assert_eq!(engine.balance_of("b1", "buyer"), 150);
        assert_eq!(engine.get_batch("b1").unwrap().total_retired, 250);
    }
}
