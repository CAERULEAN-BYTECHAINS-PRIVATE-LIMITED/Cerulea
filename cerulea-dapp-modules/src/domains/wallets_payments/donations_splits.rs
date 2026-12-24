use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "donations-splits",
    title: "Donations Splits",
    raw_category: "wallets-payments",
    domain: DappDomain::WalletsPayments,
    division: Some("dapps"),
    blurb: "Provides Donations Splits records for Donations & Charity Transparency.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Donations Splits"];

/// Builds the Blueprint fragment contributed by donations-splits.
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

/// Splits an amount across recipients using basis points summing to 10_000.
pub fn split_amount(total: u128, shares_bps: &[(String, u16)]) -> Result<Vec<(String, u128)>, ModuleError> {
    let sum: u32 = shares_bps.iter().map(|(_, b)| u32::from(*b)).sum();
    if sum != 10_000 {
        return Err(ModuleError::InvalidInput("Split shares must sum to 10000 bps".into()));
    }
    Ok(shares_bps
        .iter()
        .map(|(acct, bps)| (acct.clone(), total.saturating_mul(u128::from(*bps)) / 10_000))
        .collect())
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
    fn splits_exact_basis_points() {
        let out = split_amount(1_000, &[("a".into(), 7_000), ("b".into(), 3_000)]).unwrap();
        assert_eq!(out, vec![("a".into(), 700), ("b".into(), 300)]);
        assert!(split_amount(1_000, &[("a".into(), 5_000)]).is_err());
    }
}
