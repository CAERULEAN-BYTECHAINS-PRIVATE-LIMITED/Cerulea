use std::collections::{BTreeMap, BTreeSet};

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "welfare-disbursement",
    title: "Welfare Scheme Disbursement",
    raw_category: "Government",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Targeted benefit transfer with eligibility verification, duplicate detection, beneficiary identity linkage, and utilisation tracking.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["Beneficiary", "BenefitTransfer"];

pub const ACTIONS: &[&str] = &[
    "enroll_beneficiary",
    "disburse_benefit",
    "total_disbursed",
    "remaining_budget",
    "anchor_record",
];

/// Represents one verifiable record anchored by welfare-scheme-disbursement.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for welfare-scheme-disbursement.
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

/// Builds the Blueprint fragment contributed by welfare-scheme-disbursement.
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
pub struct BenefitTransfer {
    pub transfer_id: String,
    pub cycle_id: String,
    pub beneficiary_hash: String,
    pub amount: u128,
    pub disbursed_at: u64,
}

/// Stateful welfare benefit disbursement engine with duplicate-claim prevention and budget caps.
#[derive(Debug, Default)]
pub struct WelfareDisbursementEngine {
    budget: u128,
    disbursed_total: u128,
    enrolled: BTreeSet<String>,
    paid_cycles: BTreeSet<(String, String)>,
    transfers: Vec<BenefitTransfer>,
}

impl WelfareDisbursementEngine {
    pub fn new(budget: u128) -> Self {
        Self {
            budget,
            disbursed_total: 0,
            enrolled: BTreeSet::new(),
            paid_cycles: BTreeSet::new(),
            transfers: Vec::new(),
        }
    }

    pub fn enroll_beneficiary(&mut self, identity_secret: &[u8]) -> Result<String, ModuleError> {
        if identity_secret.is_empty() {
            return Err(ModuleError::InvalidInput("Beneficiary identity bytes are required.".into()));
        }
        let hash = sha256_hex(identity_secret);
        if !self.enrolled.insert(hash.clone()) {
            return Err(ModuleError::AlreadyExists("Duplicate beneficiary detected.".into()));
        }
        Ok(hash)
    }

    pub fn disburse_benefit(
        &mut self,
        transfer_id: &str,
        cycle_id: &str,
        beneficiary_hash: &str,
        amount: u128,
        now: u64,
    ) -> Result<BenefitTransfer, ModuleError> {
        require_non_empty(transfer_id, "transfer_id")?;
        require_non_empty(cycle_id, "cycle_id")?;
        require_positive_u128(amount, "amount")?;
        if !self.enrolled.contains(beneficiary_hash) {
            return Err(ModuleError::Unauthorized("Beneficiary is not enrolled or eligible.".into()));
        }
        let key = (cycle_id.to_string(), beneficiary_hash.to_string());
        if self.paid_cycles.contains(&key) {
            return Err(ModuleError::AlreadyExists("Beneficiary already paid in this cycle.".into()));
        }
        let remaining = self.budget.saturating_sub(self.disbursed_total);
        if amount > remaining {
            return Err(ModuleError::InsufficientBalance { available: remaining, required: amount });
        }
        self.disbursed_total = self.disbursed_total.saturating_add(amount);
        self.paid_cycles.insert(key);
        let tx = BenefitTransfer {
            transfer_id: transfer_id.to_string(),
            cycle_id: cycle_id.to_string(),
            beneficiary_hash: beneficiary_hash.to_string(),
            amount,
            disbursed_at: now,
        };
        self.transfers.push(tx.clone());
        Ok(tx)
    }

    pub fn total_disbursed(&self) -> u128 {
        self.disbursed_total
    }

    pub fn remaining_budget(&self) -> u128 {
        self.budget.saturating_sub(self.disbursed_total)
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
    fn engine_prevents_duplicates_and_enforces_budget() {
        let mut engine = WelfareDisbursementEngine::new(1_000);
        let h = engine.enroll_beneficiary(b"aadhaar-token-1").unwrap();
        assert!(engine.enroll_beneficiary(b"aadhaar-token-1").is_err());
        engine.disburse_benefit("tx-1", "2026-12", &h, 600, 100).unwrap();
        assert!(engine.disburse_benefit("tx-2", "2026-12", &h, 100, 101).is_err());
        assert!(engine.disburse_benefit("tx-3", "2027-01", &h, 500, 200).is_err());
        assert_eq!(engine.remaining_budget(), 400);
    }
}
