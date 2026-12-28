use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "microfinance-group-ledger",
    title: "Microfinance Group Ledger",
    raw_category: "Finance",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "SHG and JLG group formation, member KYC linkage, joint liability records, repayment tracking, and credit history anchoring for PMJDY-aligned inclusion.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["MicrofinanceGroup", "RepaymentRecord"];

pub const ACTIONS: &[&str] = &[
    "create_group",
    "add_member",
    "record_loan",
    "record_repayment",
    "remaining_balance",
    "anchor_record",
];

/// Represents one verifiable record anchored by microfinance-group-ledger.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for microfinance-group-ledger.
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

/// Builds the Blueprint fragment contributed by microfinance-group-ledger.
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
pub struct MicrofinanceGroup {
    pub id: String,
    pub group_type: String,
    pub max_size: usize,
    pub members: Vec<String>,
    pub loan_principal: u128,
    pub total_repaid: u128,
}

/// Stateful SHG/JLG microfinance ledger managing group caps, loans, and repayments.
#[derive(Debug, Default)]
pub struct MicrofinanceGroupEngine {
    groups: BTreeMap<String, MicrofinanceGroup>,
}

impl MicrofinanceGroupEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn create_group(
        &mut self,
        id: &str,
        group_type: &str,
        max_size: usize,
    ) -> Result<MicrofinanceGroup, ModuleError> {
        require_non_empty(id, "id")?;
        require_non_empty(group_type, "group_type")?;
        if max_size < 2 {
            return Err(ModuleError::InvalidInput("Group max_size must be at least 2.".into()));
        }
        if self.groups.contains_key(id) {
            return Err(ModuleError::AlreadyExists(format!("Group '{id}' already exists.")));
        }
        let g = MicrofinanceGroup {
            id: id.to_string(),
            group_type: group_type.to_string(),
            max_size,
            members: Vec::new(),
            loan_principal: 0,
            total_repaid: 0,
        };
        self.groups.insert(id.to_string(), g.clone());
        Ok(g)
    }

    pub fn add_member(&mut self, group_id: &str, member_id: &str) -> Result<(), ModuleError> {
        require_non_empty(member_id, "member_id")?;
        let g = self
            .groups
            .get_mut(group_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Group '{group_id}' not found.")))?;
        if g.members.len() >= g.max_size {
            return Err(ModuleError::InvalidInput("Group member capacity reached.".into()));
        }
        if g.members.iter().any(|m| m == member_id) {
            return Err(ModuleError::AlreadyExists("Member already belongs to this group.".into()));
        }
        g.members.push(member_id.to_string());
        Ok(())
    }

    pub fn record_loan(&mut self, group_id: &str, amount: u128) -> Result<(), ModuleError> {
        require_positive_u128(amount, "amount")?;
        let g = self
            .groups
            .get_mut(group_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Group '{group_id}' not found.")))?;
        g.loan_principal = g.loan_principal.saturating_add(amount);
        Ok(())
    }

    pub fn record_repayment(&mut self, group_id: &str, amount: u128) -> Result<u128, ModuleError> {
        require_positive_u128(amount, "amount")?;
        let g = self
            .groups
            .get_mut(group_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Group '{group_id}' not found.")))?;
        let remaining = g.loan_principal.saturating_sub(g.total_repaid);
        if amount > remaining {
            return Err(ModuleError::InvalidInput("Repayment exceeds remaining balance.".into()));
        }
        g.total_repaid = g.total_repaid.saturating_add(amount);
        Ok(g.loan_principal.saturating_sub(g.total_repaid))
    }

    pub fn remaining_balance(&self, group_id: &str) -> Result<u128, ModuleError> {
        let g = self
            .groups
            .get(group_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Group '{group_id}' not found.")))?;
        Ok(g.loan_principal.saturating_sub(g.total_repaid))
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
    fn engine_manages_group_members_loans_and_repayments() {
        let mut engine = MicrofinanceGroupEngine::new();
        engine.create_group("shg-1", "SHG", 2).unwrap();
        engine.add_member("shg-1", "m1").unwrap();
        engine.add_member("shg-1", "m2").unwrap();
        assert!(engine.add_member("shg-1", "m3").is_err());
        engine.record_loan("shg-1", 10_000).unwrap();
        assert_eq!(engine.record_repayment("shg-1", 4_000).unwrap(), 6_000);
        assert!(engine.record_repayment("shg-1", 7_000).is_err());
        assert_eq!(engine.remaining_balance("shg-1").unwrap(), 6_000);
    }
}
