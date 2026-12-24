use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "tipping-micropayments",
    title: "Tipping Micropayments",
    raw_category: "wallets-payments",
    domain: DappDomain::WalletsPayments,
    division: Some("dapps"),
    blurb: "Provides Tipping Micropayments records for Social App.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Tipping Micropayments"];

/// Builds the Blueprint fragment contributed by tipping-micropayments.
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
use crate::validator::require_positive_u128;

#[derive(Debug, Default)]
pub struct TipJar {
    totals: BTreeMap<String, u128>,
}

impl TipJar {
    pub fn tip(&mut self, creator: &str, amount: u128) -> Result<u128, ModuleError> {
        require_positive_u128(amount, "tip amount")?;
        let next = self.total_for(creator).saturating_add(amount);
        self.totals.insert(creator.to_string(), next);
        Ok(next)
    }

    pub fn total_for(&self, creator: &str) -> u128 {
        self.totals.get(creator).copied().unwrap_or(0)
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
    fn accumulates_creator_tips() {
        let mut jar = TipJar::default();
        assert_eq!(jar.tip("bob", 25).unwrap(), 25);
        assert_eq!(jar.tip("bob", 15).unwrap(), 40);
        assert!(jar.tip("bob", 0).is_err());
    }
}
