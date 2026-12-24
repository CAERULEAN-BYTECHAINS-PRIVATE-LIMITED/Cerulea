use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "push-adapters",
    title: "Push Notifications (FCM/APNs)",
    raw_category: "Messaging & Realtime",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Adapters for mobile/web push notifications.",
    depends_on: &["notifications"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by push-adapters.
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
pub enum PushPlatform { Fcm, Apns, WebPush }

/// Device token registry and payload dispatcher for FCM/APNs/WebPush.
#[derive(Debug, Default)]
pub struct PushAdapterEngine {
    tokens: BTreeMap<String, BTreeSet<(String, &'static str)>>,
}

impl PushAdapterEngine {
    pub fn register_token(&mut self, account: &str, token: &str, platform: PushPlatform) -> Result<(), ModuleError> {
        require_non_empty(account, "account")?;
        require_non_empty(token, "token")?;
        let tag = match platform { PushPlatform::Fcm => "fcm", PushPlatform::Apns => "apns", PushPlatform::WebPush => "web" };
        self.tokens.entry(account.to_string()).or_default().insert((token.to_string(), tag));
        Ok(())
    }

    pub fn token_count(&self, account: &str) -> usize {
        self.tokens.get(account).map(|s| s.len()).unwrap_or(0)
    }

    pub fn unregister_token(&mut self, account: &str, token: &str) {
        if let Some(set) = self.tokens.get_mut(account) {
            set.retain(|(t, _)| t != token);
        }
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
    fn registers_and_unregisters_push_tokens() {
        let mut p = PushAdapterEngine::default();
        p.register_token("alice", "tok_1", PushPlatform::Fcm).unwrap();
        p.register_token("alice", "tok_2", PushPlatform::Apns).unwrap();
        assert_eq!(p.token_count("alice"), 2);
        p.unregister_token("alice", "tok_1");
        assert_eq!(p.token_count("alice"), 1);
    }
}
