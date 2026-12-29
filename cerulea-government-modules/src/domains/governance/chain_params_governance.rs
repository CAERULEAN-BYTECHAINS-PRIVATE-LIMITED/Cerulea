use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, GovError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "chain-params-governance",
    title: "Chain Parameters & Governance",
    raw_category: "Governance",
    domain: "governance",
    division: None,
    blurb: "Managed updates to fees, limits, and protocol params.",
    depends_on: &["consensus"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Chain Params Governance"];
pub const ACTIONS: &[&str] = &["propose_param", "approve_proposal", "execute_proposal", "get_param"];

pub const PARAM_PROPOSAL_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "param_key", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "param_value", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "executed", field_type: "boolean", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "rationale", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "discussion_url", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: false },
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
pub struct ParamProposal {
    pub id: String,
    pub key: String,
    pub value: String,
    pub approvals: BTreeSet<String>,
    pub executed: bool,
}

/// Governed chain parameter controller requiring multi-organisation quorum approval.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChainParamsGovernance {
    required_quorum: usize,
    orgs: BTreeSet<String>,
    params: BTreeMap<String, String>,
    proposals: BTreeMap<String, ParamProposal>,
}

impl ChainParamsGovernance {
    pub fn new(orgs: &[&str], required_quorum: usize) -> Result<Self, GovError> {
        let org_set: BTreeSet<String> = orgs.iter().map(|o| (*o).to_string()).collect();
        if org_set.is_empty() || required_quorum == 0 || required_quorum > org_set.len() {
            return Err(GovError::InvalidInput("Invalid governance orgs or quorum.".into()));
        }
        Ok(Self { required_quorum, orgs: org_set, params: BTreeMap::new(), proposals: BTreeMap::new() })
    }

    pub fn propose(&mut self, caller: &str, id: &str, key: &str, value: &str) -> Result<(), GovError> {
        if !self.orgs.contains(caller) { return Err(GovError::Unauthorized("Unknown organisation.".into())); }
        let mut approvals = BTreeSet::new();
        approvals.insert(caller.to_string());
        self.proposals.insert(id.to_string(), ParamProposal { id: id.to_string(), key: key.to_string(), value: value.to_string(), approvals, executed: false });
        Ok(())
    }

    pub fn approve(&mut self, caller: &str, id: &str) -> Result<usize, GovError> {
        if !self.orgs.contains(caller) { return Err(GovError::Unauthorized("Unknown organisation.".into())); }
        let p = self.proposals.get_mut(id).ok_or_else(|| GovError::NotFound("Proposal not found.".into()))?;
        p.approvals.insert(caller.to_string());
        Ok(p.approvals.len())
    }

    pub fn execute(&mut self, id: &str) -> Result<(), GovError> {
        let p = self.proposals.get_mut(id).ok_or_else(|| GovError::NotFound("Proposal not found.".into()))?;
        if p.executed { return Err(GovError::AlreadyExists("Already executed.".into())); }
        if p.approvals.len() < self.required_quorum {
            return Err(GovError::QuorumNotMet { approvals: p.approvals.len(), required: self.required_quorum });
        }
        p.executed = true;
        self.params.insert(p.key.clone(), p.value.clone());
        Ok(())
    }

    pub fn get_param(&self, key: &str) -> Option<&str> { self.params.get(key).map(|s| s.as_str()) }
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
    fn requires_multi_org_quorum_before_param_change() {
        let mut gov = ChainParamsGovernance::new(&["ministry_a", "ministry_b", "auditor"], 2).unwrap();
        gov.propose("ministry_a", "p1", "block_interval_ms", "3000").unwrap();
        assert!(matches!(gov.execute("p1"), Err(GovError::QuorumNotMet { approvals: 1, required: 2 })));
        gov.approve("auditor", "p1").unwrap();
        gov.execute("p1").unwrap();
        assert_eq!(gov.get_param("block_interval_ms"), Some("3000"));
    }
}
