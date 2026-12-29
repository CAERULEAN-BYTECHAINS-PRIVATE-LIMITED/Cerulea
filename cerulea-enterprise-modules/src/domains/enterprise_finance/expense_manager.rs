use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "expense-manager",
    title: "Expense Manager",
    raw_category: "Enterprise Finance",
    domain: "enterprise_finance",
    division: None,
    blurb: "Expense submission, approval, and reimbursement flows.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Expense Manager"];
pub const ACTIONS: &[&str] = &["submit", "approve", "pay", "budget_remaining"];

pub const PAYOUT_REQUEST_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "requester", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "amount", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "memo", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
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
pub enum RequestStatus { Pending, Approved, Paid, Rejected }

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PayoutRequest {
    pub id: String,
    pub requester: String,
    pub amount: u128,
    pub memo: String,
    pub status: RequestStatus,
}

/// Budgeted payout engine enforcing maker-checker approval and treasury headroom.
pub struct ExpenseManagerEngine {
    approver: String,
    budget_remaining: u128,
    requests: BTreeMap<String, PayoutRequest>,
    next_seq: u64,
}

impl ExpenseManagerEngine {
    pub fn new(approver: &str, initial_budget: u128) -> Result<Self, EnterpriseError> {
        if approver.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("approver is required".into()));
        }
        Ok(Self { approver: approver.to_string(), budget_remaining: initial_budget, requests: BTreeMap::new(), next_seq: 1 })
    }

    pub fn submit(&mut self, requester: &str, amount: u128, memo: &str) -> Result<PayoutRequest, EnterpriseError> {
        if requester.trim().is_empty() || amount == 0 {
            return Err(EnterpriseError::InvalidInput("requester and positive amount required".into()));
        }
        let id = format!("req_{:06}", self.next_seq);
        self.next_seq += 1;
        let req = PayoutRequest { id: id.clone(), requester: requester.to_string(), amount, memo: memo.to_string(), status: RequestStatus::Pending };
        self.requests.insert(id, req.clone());
        Ok(req)
    }

    pub fn approve(&mut self, caller: &str, id: &str) -> Result<(), EnterpriseError> {
        if caller != self.approver {
            return Err(EnterpriseError::Unauthorized("only approver can approve".into()));
        }
        let req = self.requests.get_mut(id).ok_or_else(|| EnterpriseError::NotFound(id.into()))?;
        if req.requester == caller {
            return Err(EnterpriseError::Restricted("self-approval is not allowed".into()));
        }
        if req.status != RequestStatus::Pending {
            return Err(EnterpriseError::Restricted("request is not pending".into()));
        }
        req.status = RequestStatus::Approved;
        Ok(())
    }

    pub fn pay(&mut self, caller: &str, id: &str) -> Result<(), EnterpriseError> {
        if caller != self.approver {
            return Err(EnterpriseError::Unauthorized("only approver can disburse".into()));
        }
        let amount = {
            let req = self.requests.get(id).ok_or_else(|| EnterpriseError::NotFound(id.into()))?;
            if req.status != RequestStatus::Approved {
                return Err(EnterpriseError::Restricted("request must be approved first".into()));
            }
            req.amount
        };
        if self.budget_remaining < amount {
            return Err(EnterpriseError::InsufficientFunds { available: self.budget_remaining as i128, required: amount as i128 });
        }
        self.budget_remaining -= amount;
        self.requests.get_mut(id).unwrap().status = RequestStatus::Paid;
        Ok(())
    }

    pub fn budget_remaining(&self) -> u128 { self.budget_remaining }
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
    fn enforces_maker_checker_and_budget() {
        let mut eng = ExpenseManagerEngine::new("finance", 500).unwrap();
        let r = eng.submit("alice", 300, "travel").unwrap();
        assert!(matches!(eng.pay("finance", &r.id), Err(EnterpriseError::Restricted(_))));
        eng.approve("finance", &r.id).unwrap();
        eng.pay("finance", &r.id).unwrap();
        assert_eq!(eng.budget_remaining(), 200);
    }
}
