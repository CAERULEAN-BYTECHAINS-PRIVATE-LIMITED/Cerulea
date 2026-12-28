use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "gasless-relayer",
    title: "Gasless Relayer",
    raw_category: "wallets-payments",
    domain: DappDomain::WalletsPayments,
    division: None,
    blurb: "Sponsor transaction gas for better onboarding.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub const ACTIONS: &[&str] = &["set_quota", "relay"];

/// Builds the Blueprint fragment contributed by gasless-relayer.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

pub use super::handlers::RelayerQuotaState;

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
    fn relays_within_quota_and_blocks_nonce_reuse() {
        let mut r = RelayerQuotaState::default();
        r.set_quota("alice", 2);
        assert_eq!(r.relay("alice", "n1").unwrap(), 1);
        assert!(r.relay("alice", "n1").is_err());
        assert_eq!(r.relay("alice", "n2").unwrap(), 0);
        assert!(r.relay("alice", "n3").is_err());
    }
}
