use std::collections::BTreeMap;

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "smart-legal-contract",
    title: "Smart Legal Contract Engine",
    raw_category: "Legal",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Clause-by-clause legal contract authoring with on-chain obligation tracking, event triggers, and breach notification.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["LegalContract", "ContractClause"];

pub const ACTIONS: &[&str] = &[
    "create_contract",
    "add_clause",
    "mark_clause_fulfilled",
    "report_breach",
    "breached_clauses",
    "anchor_record",
];

/// Represents one verifiable record anchored by smart-legal-contract-engine.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for smart-legal-contract-engine.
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

/// Builds the Blueprint fragment contributed by smart-legal-contract-engine.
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
pub enum ClauseStatus {
    Pending,
    Fulfilled,
    Breached,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ContractClause {
    pub id: String,
    pub obligor: String,
    pub due_at: u64,
    pub text_hash: String,
    pub status: ClauseStatus,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LegalContract {
    pub id: String,
    pub parties: Vec<String>,
    pub clauses: Vec<ContractClause>,
}

/// Stateful clause-by-clause smart legal contract engine tracking obligations and breaches.
#[derive(Debug, Default)]
pub struct SmartLegalContractEngine {
    contracts: BTreeMap<String, LegalContract>,
}

impl SmartLegalContractEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn create_contract(&mut self, id: &str, parties: Vec<String>) -> Result<LegalContract, ModuleError> {
        require_non_empty(id, "id")?;
        if parties.len() < 2 {
            return Err(ModuleError::InvalidInput("At least two parties are required.".into()));
        }
        if self.contracts.contains_key(id) {
            return Err(ModuleError::AlreadyExists(format!("Contract '{id}' already exists.")));
        }
        let c = LegalContract {
            id: id.to_string(),
            parties,
            clauses: Vec::new(),
        };
        self.contracts.insert(id.to_string(), c.clone());
        Ok(c)
    }

    pub fn add_clause(
        &mut self,
        contract_id: &str,
        clause_id: &str,
        obligor: &str,
        due_at: u64,
        clause_text: &str,
    ) -> Result<(), ModuleError> {
        require_non_empty(clause_id, "clause_id")?;
        require_non_empty(obligor, "obligor")?;
        let c = self
            .contracts
            .get_mut(contract_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Contract '{contract_id}' not found.")))?;
        c.clauses.push(ContractClause {
            id: clause_id.to_string(),
            obligor: obligor.to_string(),
            due_at,
            text_hash: sha256_hex(clause_text.as_bytes()),
            status: ClauseStatus::Pending,
        });
        Ok(())
    }

    pub fn mark_clause_fulfilled(
        &mut self,
        contract_id: &str,
        clause_id: &str,
    ) -> Result<(), ModuleError> {
        let c = self
            .contracts
            .get_mut(contract_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Contract '{contract_id}' not found.")))?;
        let cl = c
            .clauses
            .iter_mut()
            .find(|cl| cl.id == clause_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Clause '{clause_id}' not found.")))?;
        if cl.status != ClauseStatus::Pending {
            return Err(ModuleError::InvalidInput("Only pending clauses can be fulfilled.".into()));
        }
        cl.status = ClauseStatus::Fulfilled;
        Ok(())
    }

    pub fn report_breach(
        &mut self,
        contract_id: &str,
        clause_id: &str,
        now: u64,
    ) -> Result<(), ModuleError> {
        let c = self
            .contracts
            .get_mut(contract_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Contract '{contract_id}' not found.")))?;
        let cl = c
            .clauses
            .iter_mut()
            .find(|cl| cl.id == clause_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Clause '{clause_id}' not found.")))?;
        if cl.status != ClauseStatus::Pending || now <= cl.due_at {
            return Err(ModuleError::InvalidInput("Clause is not overdue or already resolved.".into()));
        }
        cl.status = ClauseStatus::Breached;
        Ok(())
    }

    pub fn breached_clauses(&self, contract_id: &str) -> Vec<&ContractClause> {
        self.contracts
            .get(contract_id)
            .map(|c| c.clauses.iter().filter(|cl| cl.status == ClauseStatus::Breached).collect())
            .unwrap_or_default()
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
    fn engine_tracks_clauses_fulfillment_and_breaches() {
        let mut engine = SmartLegalContractEngine::new();
        engine.create_contract("slc-1", vec!["buyer".into(), "seller".into()]).unwrap();
        engine.add_clause("slc-1", "cl-1", "seller", 100, "Deliver goods").unwrap();
        assert!(engine.report_breach("slc-1", "cl-1", 50).is_err());
        engine.report_breach("slc-1", "cl-1", 101).unwrap();
        assert_eq!(engine.breached_clauses("slc-1").len(), 1);
    }
}
