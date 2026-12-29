use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, GovError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "govt-grievance",
    title: "Grievance Handling & Escalation",
    raw_category: "Government",
    domain: "government",
    division: None,
    blurb: "Grievance Handling & Escalation for sovereign Government deployments.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];
pub const ACTIONS: &[&str] = &["file_grievance", "begin_review", "escalate_overdue", "resolve_grievance"];

pub const GRIEVANCE_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "citizen", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "sla_deadline", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "description", field_type: "text", storage: FieldStorage::Database, required: true, unique: false, private: true },
    FieldSchema { name: "contact_phone", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
    FieldSchema { name: "resolution_note", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: false },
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
pub enum GrievanceStatus {
    Filed,
    InReview,
    Resolved,
    Escalated,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Grievance {
    pub id: String,
    pub citizen: String,
    pub sla_deadline: u64,
    pub status: GrievanceStatus,
}

/// Citizen grievance redressal workflow enforcing SLA escalation rules.
#[derive(Debug, Default)]
pub struct GrievanceEngine {
    cases: BTreeMap<String, Grievance>,
}

impl GrievanceEngine {
    pub fn file(&mut self, id: &str, citizen: &str, sla_deadline: u64) -> Result<(), GovError> {
        if id.trim().is_empty() || citizen.trim().is_empty() {
            return Err(GovError::InvalidInput("id and citizen required.".into()));
        }
        if self.cases.contains_key(id) {
            return Err(GovError::AlreadyExists("Grievance already exists.".into()));
        }
        self.cases.insert(
            id.to_string(),
            Grievance {
                id: id.to_string(),
                citizen: citizen.to_string(),
                sla_deadline,
                status: GrievanceStatus::Filed,
            },
        );
        Ok(())
    }

    pub fn begin_review(&mut self, id: &str) -> Result<(), GovError> {
        let c = self.cases.get_mut(id).ok_or_else(|| GovError::NotFound("Grievance not found.".into()))?;
        if c.status == GrievanceStatus::Resolved {
            return Err(GovError::InvalidInput("Already resolved.".into()));
        }
        c.status = GrievanceStatus::InReview;
        Ok(())
    }

    pub fn escalate_overdue(&mut self, id: &str, now: u64) -> Result<(), GovError> {
        let c = self.cases.get_mut(id).ok_or_else(|| GovError::NotFound("Grievance not found.".into()))?;
        if c.status == GrievanceStatus::Resolved {
            return Err(GovError::InvalidInput("Already resolved.".into()));
        }
        if now <= c.sla_deadline {
            return Err(GovError::InvalidInput("SLA deadline has not passed.".into()));
        }
        c.status = GrievanceStatus::Escalated;
        Ok(())
    }

    pub fn resolve(&mut self, id: &str) -> Result<(), GovError> {
        let c = self.cases.get_mut(id).ok_or_else(|| GovError::NotFound("Grievance not found.".into()))?;
        c.status = GrievanceStatus::Resolved;
        Ok(())
    }

    pub fn status(&self, id: &str) -> Option<GrievanceStatus> {
        self.cases.get(id).map(|c| c.status)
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
    fn reviews_escalates_overdue_grievances_and_resolves() {
        let mut eng = GrievanceEngine::default();
        eng.file("gr1", "c1", 100).unwrap();
        eng.begin_review("gr1").unwrap();
        assert_eq!(eng.status("gr1"), Some(GrievanceStatus::InReview));
        assert!(eng.escalate_overdue("gr1", 50).is_err());
        eng.escalate_overdue("gr1", 101).unwrap();
        assert_eq!(eng.status("gr1"), Some(GrievanceStatus::Escalated));
        eng.resolve("gr1").unwrap();
        assert!(eng.escalate_overdue("gr1", 200).is_err());
    }

    #[test]
    fn keeps_description_in_db_and_status_on_chain() {
        let mut values = BTreeMap::new();
        values.insert("status".into(), "Escalated".into());
        values.insert("description".into(), "private complaint details".into());
        let (on_chain, db) = route_storage(GRIEVANCE_SCHEMA, &values);
        assert_eq!(on_chain.get("status").map(String::as_str), Some("Escalated"));
        assert!(!on_chain.contains_key("description"));
        assert_eq!(db.get("status").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert_eq!(db.get("description").map(String::as_str), Some("private complaint details"));
    }
}
