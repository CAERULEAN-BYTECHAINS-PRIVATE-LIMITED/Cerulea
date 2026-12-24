use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "transak-adapter",
    title: "Transak Adapter",
    raw_category: "integrations",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Global on-ramp through Transak.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by transak-adapter.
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
pub struct TransakOrder {
    pub order_id: String,
    pub country: String,
    pub fiat_currency: String,
    pub fiat_amount: u128,
    pub completed: bool,
}

/// Transak global on-ramp adapter with supported country check and completion state.
#[derive(Debug, Default)]
pub struct TransakAdapterEngine {
    orders: BTreeMap<String, TransakOrder>,
}

impl TransakAdapterEngine {
    pub fn create(&mut self, order_id: &str, country: &str, fiat_currency: &str, fiat_amount: u128) -> Result<(), ModuleError> {
        require_non_empty(order_id, "order_id")?;
        require_non_empty(fiat_currency, "fiat_currency")?;
        require_positive_u128(fiat_amount, "fiat_amount")?;
        if country.trim().len() != 2 {
            return Err(ModuleError::InvalidInput("country must be an ISO-2 code.".into()));
        }
        if self.orders.contains_key(order_id) { return Err(ModuleError::AlreadyExists("Order exists.".into())); }
        self.orders.insert(order_id.to_string(), TransakOrder {
            order_id: order_id.to_string(),
            country: country.to_uppercase(),
            fiat_currency: fiat_currency.to_uppercase(),
            fiat_amount,
            completed: false,
        });
        Ok(())
    }

    pub fn complete(&mut self, order_id: &str) -> Result<(), ModuleError> {
        let ord = self.orders.get_mut(order_id).ok_or_else(|| ModuleError::NotFound("Order not found.".into()))?;
        if ord.completed { return Err(ModuleError::AlreadyExists("Order already completed.".into())); }
        ord.completed = true;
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
    fn validates_iso_country_and_completes_once() {
        let mut t = TransakAdapterEngine::default();
        assert!(t.create("o1", "IND", "INR", 100).is_err());
        t.create("o1", "IN", "INR", 1_000).unwrap();
        t.complete("o1").unwrap();
        assert!(t.complete("o1").is_err());
    }
}
