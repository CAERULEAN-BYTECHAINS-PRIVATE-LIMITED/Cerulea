use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "subscriptions",
    title: "Subscriptions",
    raw_category: "wallets-payments",
    domain: DappDomain::WalletsPayments,
    division: Some("dapps"),
    blurb: "Provides Subscriptions records for Creator Platform.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Subscriptions"];

/// Builds the Blueprint fragment contributed by subscriptions.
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Subscription {
    pub subscriber: String,
    pub period_end: u64,
    pub cancelled: bool,
}

impl Subscription {
    pub fn is_active(&self, now: u64) -> bool {
        now <= self.period_end
    }

    pub fn renew(&mut self, duration: u64) -> Result<u64, ModuleError> {
        if self.cancelled {
            return Err(ModuleError::InvalidInput("Cancelled subscription cannot renew".into()));
        }
        self.period_end = self.period_end.saturating_add(duration);
        Ok(self.period_end)
    }

    pub fn cancel(&mut self) {
        self.cancelled = true;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::WalletsPayments);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn renews_and_cancels_subscription() {
        let mut sub = Subscription { subscriber: "alice".into(), period_end: 100, cancelled: false };
        assert!(sub.is_active(50));
        assert_eq!(sub.renew(100).unwrap(), 200);
        sub.cancel();
        assert!(sub.renew(100).is_err());
    }
}
