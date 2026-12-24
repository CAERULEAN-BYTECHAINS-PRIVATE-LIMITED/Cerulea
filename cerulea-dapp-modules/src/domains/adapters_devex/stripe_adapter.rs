use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "stripe-adapter",
    title: "Stripe Adapter",
    raw_category: "integrations",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Card and fiat flows through Stripe.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by stripe-adapter.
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
use crate::validator::{require_non_empty, require_positive_u128};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PaymentIntent {
    pub intent_id: String,
    pub currency: String,
    pub amount_minor: u128,
    pub succeeded: bool,
}

/// Stripe payment adapter with PaymentIntent lifecycle and webhook event deduplication.
#[derive(Debug, Default)]
pub struct StripeAdapterEngine {
    intents: BTreeMap<String, PaymentIntent>,
    processed_events: BTreeSet<String>,
}

impl StripeAdapterEngine {
    pub fn create_intent(&mut self, intent_id: &str, currency: &str, amount_minor: u128) -> Result<(), ModuleError> {
        require_non_empty(intent_id, "intent_id")?;
        require_non_empty(currency, "currency")?;
        require_positive_u128(amount_minor, "amount_minor")?;
        if self.intents.contains_key(intent_id) { return Err(ModuleError::AlreadyExists("Intent exists.".into())); }
        self.intents.insert(intent_id.to_string(), PaymentIntent {
            intent_id: intent_id.to_string(),
            currency: currency.to_uppercase(),
            amount_minor,
            succeeded: false,
        });
        Ok(())
    }

    pub fn apply_webhook_event(&mut self, event_id: &str, intent_id: &str) -> Result<bool, ModuleError> {
        require_non_empty(event_id, "event_id")?;
        if !self.processed_events.insert(event_id.to_string()) {
            return Ok(false);
        }
        let intent = self.intents.get_mut(intent_id).ok_or_else(|| ModuleError::NotFound("PaymentIntent not found.".into()))?;
        intent.succeeded = true;
        Ok(true)
    }

    pub fn is_succeeded(&self, intent_id: &str) -> bool {
        self.intents.get(intent_id).map(|i| i.succeeded).unwrap_or(false)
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
    fn handles_payment_intent_and_idempotent_webhooks() {
        let mut s = StripeAdapterEngine::default();
        s.create_intent("pi_1", "usd", 4_000).unwrap();
        assert!(s.apply_webhook_event("evt_1", "pi_1").unwrap());
        assert!(!s.apply_webhook_event("evt_1", "pi_1").unwrap());
        assert!(s.is_succeeded("pi_1"));
    }
}
