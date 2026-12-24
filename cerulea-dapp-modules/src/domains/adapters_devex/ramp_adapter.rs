use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "ramp-adapter",
    title: "Ramp Adapter",
    raw_category: "integrations",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Another on-ramp option via Ramp.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by ramp-adapter.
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
pub struct RampPurchase {
    pub purchase_id: String,
    pub fiat_currency: String,
    pub fiat_amount: u128,
    pub crypto_asset: String,
    pub settled: bool,
}

/// Ramp global on-ramp adapter with purchase validation and settlement tracking.
#[derive(Debug, Default)]
pub struct RampAdapterEngine {
    purchases: BTreeMap<String, RampPurchase>,
}

impl RampAdapterEngine {
    pub fn initiate(&mut self, purchase_id: &str, fiat_currency: &str, fiat_amount: u128, crypto_asset: &str) -> Result<(), ModuleError> {
        require_non_empty(purchase_id, "purchase_id")?;
        require_non_empty(fiat_currency, "fiat_currency")?;
        require_non_empty(crypto_asset, "crypto_asset")?;
        require_positive_u128(fiat_amount, "fiat_amount")?;
        if self.purchases.contains_key(purchase_id) { return Err(ModuleError::AlreadyExists("Purchase already exists.".into())); }
        self.purchases.insert(purchase_id.to_string(), RampPurchase {
            purchase_id: purchase_id.to_string(),
            fiat_currency: fiat_currency.to_uppercase(),
            fiat_amount,
            crypto_asset: crypto_asset.to_uppercase(),
            settled: false,
        });
        Ok(())
    }

    pub fn settle(&mut self, purchase_id: &str) -> Result<(), ModuleError> {
        let p = self.purchases.get_mut(purchase_id).ok_or_else(|| ModuleError::NotFound("Purchase not found.".into()))?;
        if p.settled { return Err(ModuleError::AlreadyExists("Purchase already settled.".into())); }
        p.settled = true;
        Ok(())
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
    fn initiates_and_settles_ramp_purchase_once() {
        let mut ramp = RampAdapterEngine::default();
        ramp.initiate("p1", "usd", 500, "usdc").unwrap();
        ramp.settle("p1").unwrap();
        assert!(ramp.settle("p1").is_err());
    }
}
