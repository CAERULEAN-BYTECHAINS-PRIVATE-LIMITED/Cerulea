use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "proposals",
    title: "Proposals",
    raw_category: "governance-treasury",
    domain: DappDomain::GovernanceTreasury,
    division: None,
    blurb: "Author, discuss, and queue actions for votes.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Proposals"];

/// Builds the Blueprint fragment contributed by proposals.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use crate::types::ModuleError;
use crate::validator::require_non_empty;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProposalStatus { Draft, Active, Queued, Executed, Cancelled }

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Proposal {
    pub id: String,
    pub author: String,
    pub title: String,
    pub description: String,
    pub status: ProposalStatus,
}

/// Proposal lifecycle engine managing draft -> active -> queued -> executed/cancelled.
#[derive(Debug, Default)]
pub struct ProposalsEngine {
    proposals: BTreeMap<String, Proposal>,
}

impl ProposalsEngine {
    pub fn create(&mut self, id: &str, author: &str, title: &str, description: &str) -> Result<(), ModuleError> {
        require_non_empty(id, "id")?;
        require_non_empty(author, "author")?;
        require_non_empty(title, "title")?;
        require_non_empty(description, "description")?;
        if self.proposals.contains_key(id) { return Err(ModuleError::AlreadyExists("Proposal exists.".into())); }
        self.proposals.insert(id.to_string(), Proposal { id: id.to_string(), author: author.to_string(), title: title.to_string(), description: description.to_string(), status: ProposalStatus::Draft });
        Ok(())
    }

    pub fn transition(&mut self, id: &str, next: ProposalStatus) -> Result<(), ModuleError> {
        let p = self.proposals.get_mut(id).ok_or_else(|| ModuleError::NotFound("Proposal not found.".into()))?;
        let allowed = matches!(
            (p.status, next),
            (ProposalStatus::Draft, ProposalStatus::Active)
                | (ProposalStatus::Active, ProposalStatus::Queued)
                | (ProposalStatus::Queued, ProposalStatus::Executed)
                | (ProposalStatus::Draft | ProposalStatus::Active | ProposalStatus::Queued, ProposalStatus::Cancelled)
        );
        if !allowed { return Err(ModuleError::InvalidInput("Invalid proposal state transition.".into())); }
        p.status = next;
        Ok(())
    }

    pub fn status(&self, id: &str) -> Option<ProposalStatus> { self.proposals.get(id).map(|p| p.status) }
}

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const PROPOSALS_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "data", field_type: "json", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::GovernanceTreasury);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn enforces_valid_proposal_transitions() {
        let mut pe = ProposalsEngine::default();
        pe.create("p1", "alice", "Raise Quorum", "Move quorum to 67%").unwrap();
        assert!(pe.transition("p1", ProposalStatus::Executed).is_err());
        pe.transition("p1", ProposalStatus::Active).unwrap();
        pe.transition("p1", ProposalStatus::Queued).unwrap();
        pe.transition("p1", ProposalStatus::Executed).unwrap();
        assert_eq!(pe.status("p1"), Some(ProposalStatus::Executed));
    }

    #[test]
    fn routes_storage_and_generates_sql_ddl() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "rec-1".into());
        row.insert("data".into(), "db-val".into());
        let (on_chain, local_db) = route_storage(PROPOSALS_SCHEMA, &row);
        assert!(on_chain.is_empty());
        assert!(sql_ddl("proposals_proposals", PROPOSALS_SCHEMA).contains("proposals_proposals"));
        assert!(!on_chain.contains_key("data"));
        assert_eq!(local_db.get("data").map(String::as_str), Some("db-val"));
    }
}
