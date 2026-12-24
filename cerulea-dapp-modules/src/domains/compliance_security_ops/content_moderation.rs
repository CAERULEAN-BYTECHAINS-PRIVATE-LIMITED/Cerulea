use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "content-moderation",
    title: "Content Moderation",
    raw_category: "Compliance & Safety",
    domain: DappDomain::ComplianceSecurityOps,
    division: None,
    blurb: "Filter or review risky user content.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by content-moderation.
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

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ModerationVerdict { Approved, Flagged, Rejected }

/// Content moderation queue checking blocked terms and reviewer decisions.
#[derive(Debug, Default)]
pub struct ContentModerationEngine {
    blocked_terms: BTreeSet<String>,
    verdicts: BTreeMap<String, ModerationVerdict>,
}

impl ContentModerationEngine {
    pub fn add_blocked_term(&mut self, term: &str) -> Result<(), ModuleError> {
        require_non_empty(term, "term")?;
        self.blocked_terms.insert(term.trim().to_lowercase());
        Ok(())
    }

    pub fn scan(&mut self, content_id: &str, text: &str) -> Result<ModerationVerdict, ModuleError> {
        require_non_empty(content_id, "content_id")?;
        let lower = text.to_lowercase();
        let verdict = if self.blocked_terms.iter().any(|t| lower.contains(t.as_str())) {
            ModerationVerdict::Flagged
        } else {
            ModerationVerdict::Approved
        };
        self.verdicts.insert(content_id.to_string(), verdict);
        Ok(verdict)
    }

    pub fn set_verdict(&mut self, content_id: &str, verdict: ModerationVerdict) -> Result<(), ModuleError> {
        require_non_empty(content_id, "content_id")?;
        self.verdicts.insert(content_id.to_string(), verdict);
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
        assert_eq!(frag.domain, DappDomain::ComplianceSecurityOps);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn flags_blocked_terms_and_accepts_manual_review() {
        let mut mod_eng = ContentModerationEngine::default();
        mod_eng.add_blocked_term("scam").unwrap();
        assert_eq!(mod_eng.scan("p1", "clean post").unwrap(), ModerationVerdict::Approved);
        assert_eq!(mod_eng.scan("p2", "obvious SCAM link").unwrap(), ModerationVerdict::Flagged);
        mod_eng.set_verdict("p2", ModerationVerdict::Rejected).unwrap();
    }
}
