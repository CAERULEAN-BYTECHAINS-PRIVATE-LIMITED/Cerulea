use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "error-tracking",
    title: "Error Tracking (SaaS Adapter)",
    raw_category: "DevEx",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Client/server error capture and tracing.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by error-tracking.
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TrackedIssue {
    pub fingerprint: String,
    pub message: String,
    pub occurrences: u64,
    pub resolved: bool,
}

/// Error tracking engine that groups events by fingerprint and tracks resolution.
#[derive(Debug, Default)]
pub struct ErrorTrackingEngine {
    issues: BTreeMap<String, TrackedIssue>,
}

impl ErrorTrackingEngine {
    pub fn capture(&mut self, fingerprint: &str, message: &str) -> Result<u64, ModuleError> {
        require_non_empty(fingerprint, "fingerprint")?;
        require_non_empty(message, "message")?;
        let issue = self.issues.entry(fingerprint.to_string()).or_insert(TrackedIssue {
            fingerprint: fingerprint.to_string(),
            message: message.to_string(),
            occurrences: 0,
            resolved: false,
        });
        issue.occurrences += 1;
        issue.resolved = false;
        Ok(issue.occurrences)
    }

    pub fn resolve(&mut self, fingerprint: &str) -> Result<(), ModuleError> {
        let issue = self.issues.get_mut(fingerprint).ok_or_else(|| ModuleError::NotFound("Issue not found.".into()))?;
        issue.resolved = true;
        Ok(())
    }

    pub fn open_count(&self) -> usize {
        self.issues.values().filter(|i| !i.resolved).count()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::AdaptersDevex);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn groups_resolves_and_reopens_on_regression() {
        let mut tracker = ErrorTrackingEngine::default();
        assert_eq!(tracker.capture("fp1", "timeout").unwrap(), 1);
        assert_eq!(tracker.capture("fp1", "timeout").unwrap(), 2);
        tracker.resolve("fp1").unwrap();
        assert_eq!(tracker.open_count(), 0);
        tracker.capture("fp1", "timeout").unwrap();
        assert_eq!(tracker.open_count(), 1);
    }
}
