use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "token-vesting-ext",
    title: "Token Vesting & Locks",
    raw_category: "DAOs & Governance",
    domain: DappDomain::GovernanceTreasury,
    division: None,
    blurb: "Linear/cliff vesting, locks, and revocation.",
    depends_on: &["erc20"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by token-vesting-ext.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

pub use crate::domains::tokens_assets::token_vesting::{TokenVestingEngine, VestingGrant};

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
    fn reuses_token_vesting_engine_for_dao_locks() {
        let mut v = TokenVestingEngine::new("dao").unwrap();
        v.create_grant("dao", "lock_1", "core", 1_000, 0, 500, 1_000, true).unwrap();
        assert!(v.claim("core", "lock_1", 200).is_err());
        assert_eq!(v.claim("core", "lock_1", 500).unwrap(), 500);
    }
}
