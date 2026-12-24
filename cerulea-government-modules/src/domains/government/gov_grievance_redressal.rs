use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "gov-grievance-redressal",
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

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

use crate::types::GovError;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GrievanceStatus { Filed, InReview, Resolved, Escalated }

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Grievance { pub id: String, pub citizen: String, pub sla_deadline: u64, pub status: GrievanceStatus }

/// Citizen grievance redressal workflow enforcing SLA escalation rules.
#[derive(Debug, Default)]
pub struct GrievanceEngine {
    cases: BTreeMap<String, Grievance>,
}

impl GrievanceEngine {
    pub fn file(&mut self, id: &str, citizen: &str, sla_deadline: u64) -> Result<(), GovError> {
        if id.trim().is_empty() || citizen.trim().is_empty() { return Err(GovError::InvalidInput("id and citizen required.".into())); }
        self.cases.insert(id.to_string(), Grievance { id: id.to_string(), citizen: citizen.to_string(), sla_deadline, status: GrievanceStatus::Filed });
        Ok(())
    }

    pub fn escalate_overdue(&mut self, id: &str, now: u64) -> Result<(), GovError> {
        let c = self.cases.get_mut(id).ok_or_else(|| GovError::NotFound("Grievance not found.".into()))?;
        if c.status == GrievanceStatus::Resolved { return Err(GovError::InvalidInput("Already resolved.".into())); }
        if now <= c.sla_deadline { return Err(GovError::InvalidInput("SLA deadline has not passed.".into())); }
        c.status = GrievanceStatus::Escalated;
        Ok(())
    }

    pub fn resolve(&mut self, id: &str) -> Result<(), GovError> {
        let c = self.cases.get_mut(id).ok_or_else(|| GovError::NotFound("Grievance not found.".into()))?;
        c.status = GrievanceStatus::Resolved;
        Ok(())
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
    fn escalates_overdue_grievances_and_resolves() {
        let mut eng = GrievanceEngine::default();
        eng.file("gr1", "c1", 100).unwrap();
        assert!(eng.escalate_overdue("gr1", 50).is_err());
        eng.escalate_overdue("gr1", 101).unwrap();
        eng.resolve("gr1").unwrap();
        assert!(eng.escalate_overdue("gr1", 200).is_err());
    }
}
