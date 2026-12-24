use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "webhooks-inbound",
    title: "Inbound Webhooks",
    raw_category: "Integrations",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Receive and validate partner/webhook events.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by webhooks-inbound.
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

/// Inbound webhook receiver with replay window, signature match, and event deduplication.
#[derive(Debug, Default)]
pub struct InboundWebhookEngine {
    max_skew_secs: u64,
    seen_event_ids: BTreeSet<String>,
}

impl InboundWebhookEngine {
    pub fn new(max_skew_secs: u64) -> Self {
        Self { max_skew_secs, seen_event_ids: BTreeSet::new() }
    }

    pub fn receive(
        &mut self,
        event_id: &str,
        expected_sig: &str,
        provided_sig: &str,
        sent_at: u64,
        now: u64,
    ) -> Result<bool, ModuleError> {
        require_non_empty(event_id, "event_id")?;
        require_non_empty(expected_sig, "expected_sig")?;
        if expected_sig != provided_sig {
            return Err(ModuleError::Unauthorized("Invalid webhook signature.".into()));
        }
        let skew = now.abs_diff(sent_at);
        if skew > self.max_skew_secs {
            return Err(ModuleError::Expired("Webhook timestamp outside replay window.".into()));
        }
        Ok(self.seen_event_ids.insert(event_id.to_string()))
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
    fn checks_signature_replay_window_and_dedupe() {
        let mut wh = InboundWebhookEngine::new(300);
        assert!(wh.receive("e1", "sig", "bad", 100, 120).is_err());
        assert!(wh.receive("e1", "sig", "sig", 100, 500).is_err());
        assert!(wh.receive("e1", "sig", "sig", 100, 150).unwrap());
        assert!(!wh.receive("e1", "sig", "sig", 100, 160).unwrap());
    }
}
