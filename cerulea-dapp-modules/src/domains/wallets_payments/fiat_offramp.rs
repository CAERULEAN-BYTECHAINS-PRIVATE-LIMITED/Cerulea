use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "fiat-offramp",
    title: "Fiat Off-Ramp",
    raw_category: "wallets-payments",
    domain: DappDomain::WalletsPayments,
    division: None,
    blurb: "Let users cash out to bank accounts or wallets.",
    depends_on: &["kyc"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by fiat-offramp.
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
pub struct OffRampQuote {
    pub currency: String,
    pub gross_amount: u128,
    pub fee: u128,
    pub net_payout: u128,
}

pub fn quote_offramp(currency: &str, gross_amount: u128, fee_bps: u16) -> Result<OffRampQuote, ModuleError> {
    require_non_empty(currency, "currency")?;
    require_positive_u128(gross_amount, "gross_amount")?;
    if fee_bps >= 10_000 {
        return Err(ModuleError::InvalidInput("fee_bps must be < 10000".into()));
    }
    let fee = gross_amount.saturating_mul(u128::from(fee_bps)) / 10_000;
    Ok(OffRampQuote {
        currency: currency.to_uppercase(),
        gross_amount,
        fee,
        net_payout: gross_amount - fee,
    })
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
    fn computes_net_fiat_offramp_payout() {
        let q = quote_offramp("usd", 1_000, 150).unwrap();
        assert_eq!((q.fee, q.net_payout), (15, 985));
    }
}
