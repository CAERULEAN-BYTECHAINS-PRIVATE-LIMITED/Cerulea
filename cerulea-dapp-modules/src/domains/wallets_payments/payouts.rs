use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "payouts",
    title: "Payouts & Settlements",
    raw_category: "Payments",
    domain: DappDomain::WalletsPayments,
    division: None,
    blurb: "Automate vendor/creator payouts with schedules.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by payouts.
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
use crate::validator::{require_non_empty, require_positive_u128};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PayoutItem {
    pub recipient: String,
    pub amount: u128,
    pub reference: String,
}

pub fn validate_payout_batch(items: &[PayoutItem], available_pool: u128) -> Result<u128, ModuleError> {
    let mut total = 0u128;
    for item in items {
        require_non_empty(&item.recipient, "recipient")?;
        require_non_empty(&item.reference, "reference")?;
        require_positive_u128(item.amount, "amount")?;
        total = total.saturating_add(item.amount);
    }
    if total > available_pool {
        return Err(ModuleError::InsufficientBalance { available: available_pool, required: total });
    }
    Ok(total)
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
    fn validates_payout_batch_against_pool() {
        let batch = vec![
            PayoutItem { recipient: "a".into(), amount: 60, reference: "r1".into() },
            PayoutItem { recipient: "b".into(), amount: 40, reference: "r2".into() },
        ];
        assert_eq!(validate_payout_batch(&batch, 100).unwrap(), 100);
        assert!(validate_payout_batch(&batch, 99).is_err());
    }
}
