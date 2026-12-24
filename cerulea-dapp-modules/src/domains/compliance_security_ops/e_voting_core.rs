use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "e-voting-core",
    title: "E Voting Core",
    raw_category: "Security & Compliance",
    domain: DappDomain::ComplianceSecurityOps,
    division: Some("shared"),
    blurb: "Provides E Voting Core records for Voting & Auditable Tallies.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["E Voting Core"];

/// Builds the Blueprint fragment contributed by e-voting-core.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use std::collections::BTreeSet;

use crate::types::ModuleError;
use crate::validator::require_non_empty;

/// Electronic voting booth enforcing voter roll eligibility, single vote, and tally.
#[derive(Debug, Default)]
pub struct EVotingEngine {
    eligible: BTreeSet<String>,
    voted: BTreeSet<String>,
    tallies: BTreeMap<String, u64>,
    closed: bool,
}

impl EVotingEngine {
    pub fn register_voter(&mut self, voter_id: &str) -> Result<(), ModuleError> {
        require_non_empty(voter_id, "voter_id")?;
        self.eligible.insert(voter_id.to_string());
        Ok(())
    }

    pub fn cast_ballot(&mut self, voter_id: &str, candidate: &str) -> Result<(), ModuleError> {
        if self.closed { return Err(ModuleError::InvalidInput("Election is closed.".into())); }
        require_non_empty(candidate, "candidate")?;
        if !self.eligible.contains(voter_id) { return Err(ModuleError::Unauthorized("Voter not eligible.".into())); }
        if !self.voted.insert(voter_id.to_string()) { return Err(ModuleError::DuplicateVote); }
        *self.tallies.entry(candidate.to_string()).or_insert(0) += 1;
        Ok(())
    }

    pub fn close(&mut self) { self.closed = true; }
    pub fn tally(&self, candidate: &str) -> u64 { self.tallies.get(candidate).copied().unwrap_or(0) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::ComplianceSecurityOps);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn enforces_eligibility_single_ballot_and_close() {
        let mut ev = EVotingEngine::default();
        ev.register_voter("v1").unwrap();
        assert!(ev.cast_ballot("stranger", "A").is_err());
        ev.cast_ballot("v1", "A").unwrap();
        assert!(matches!(ev.cast_ballot("v1", "B"), Err(ModuleError::DuplicateVote)));
        ev.close();
        assert_eq!(ev.tally("A"), 1);
    }
}
