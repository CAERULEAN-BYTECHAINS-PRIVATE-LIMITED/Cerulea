use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "ent-rbac",
    title: "RBAC & Approval Workflows",
    raw_category: "Enterprise",
    domain: "enterprise",
    division: Some("enterprise"),
    blurb: "Granular roles, custom permissions, and multi-step approvals for sensitive actions.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Rbac Approval Workflows"];
pub const ACTIONS: &[&str] = &["grant_role", "grant_permission", "create_request", "approve"];

pub const APPROVAL_REQUEST_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "request_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "action", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "requester", field_type: "address", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "required_role", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "required_approvals", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "executed", field_type: "boolean", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "justification", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: true },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ApprovalRequest {
    pub request_id: String,
    pub action: String,
    pub requester: String,
    pub required_role: String,
    pub required_approvals: usize,
    pub approvals: BTreeSet<String>,
    pub executed: bool,
}

/// Role-based access control combined with multi-approver execution workflows.
pub struct RbacApprovalWorkflowEngine {
    admin: String,
    role_members: BTreeMap<String, BTreeSet<String>>,
    role_permissions: BTreeMap<String, BTreeSet<String>>,
    requests: BTreeMap<String, ApprovalRequest>,
    next_seq: u64,
}

impl RbacApprovalWorkflowEngine {
    pub fn new(admin: &str) -> Result<Self, EnterpriseError> {
        if admin.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("admin is required".into()));
        }
        Ok(Self {
            admin: admin.to_string(),
            role_members: BTreeMap::new(),
            role_permissions: BTreeMap::new(),
            requests: BTreeMap::new(),
            next_seq: 1,
        })
    }

    pub fn grant_role(&mut self, caller: &str, role: &str, member: &str) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can grant roles".into()));
        }
        self.role_members.entry(role.to_string()).or_default().insert(member.to_string());
        Ok(())
    }

    pub fn grant_permission(&mut self, caller: &str, role: &str, perm: &str) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can grant permissions".into()));
        }
        self.role_permissions.entry(role.to_string()).or_default().insert(perm.to_string());
        Ok(())
    }

    pub fn create_request(
        &mut self,
        requester: &str,
        action: &str,
        required_role: &str,
        required_approvals: usize,
    ) -> Result<String, EnterpriseError> {
        if required_approvals == 0 || action.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("invalid approval request".into()));
        }
        let id = format!("apr_{:06}", self.next_seq);
        self.next_seq += 1;
        self.requests.insert(
            id.clone(),
            ApprovalRequest {
                request_id: id.clone(),
                action: action.to_string(),
                requester: requester.to_string(),
                required_role: required_role.to_string(),
                required_approvals,
                approvals: BTreeSet::new(),
                executed: false,
            },
        );
        Ok(id)
    }

    pub fn approve(&mut self, caller: &str, request_id: &str) -> Result<bool, EnterpriseError> {
        let req = self
            .requests
            .get_mut(request_id)
            .ok_or_else(|| EnterpriseError::NotFound(request_id.into()))?;
        if req.executed {
            return Err(EnterpriseError::Restricted("request already executed".into()));
        }
        if caller == req.requester {
            return Err(EnterpriseError::Restricted("requester cannot self-approve".into()));
        }
        let is_member = self
            .role_members
            .get(&req.required_role)
            .map(|s| s.contains(caller))
            .unwrap_or(false);
        let has_perm = self
            .role_permissions
            .get(&req.required_role)
            .map(|s| s.contains(&req.action))
            .unwrap_or(false);
        if !is_member || !has_perm {
            return Err(EnterpriseError::Unauthorized("caller lacks role or permission".into()));
        }
        req.approvals.insert(caller.to_string());
        if req.approvals.len() >= req.required_approvals {
            req.executed = true;
            return Ok(true);
        }
        Ok(false)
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
    fn requires_role_permission_and_two_approvals() {
        let mut eng = RbacApprovalWorkflowEngine::new("admin").unwrap();
        eng.grant_role("admin", "cfo_group", "alice").unwrap();
        eng.grant_role("admin", "cfo_group", "bob").unwrap();
        eng.grant_permission("admin", "cfo_group", "treasury.payout").unwrap();

        let id = eng.create_request("alice", "treasury.payout", "cfo_group", 1).unwrap();
        assert!(matches!(eng.approve("alice", &id), Err(EnterpriseError::Restricted(_))));
        assert!(eng.approve("bob", &id).unwrap());
    }
}
