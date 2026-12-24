use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "webhooks-outbound",
    title: "Outbound Webhooks",
    raw_category: "Integrations",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Deliver signed event webhooks to partners.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by webhooks-outbound.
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
use crate::validator::require_non_empty;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DeliveryStatus { Pending, Delivered, Failed }

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OutboundDelivery {
    pub id: u64,
    pub target_url: String,
    pub event_type: String,
    pub attempts: u8,
    pub status: DeliveryStatus,
}

/// Outbound webhook dispatcher validating HTTPS targets and tracking retries.
#[derive(Debug, Default)]
pub struct OutboundWebhookEngine {
    next_id: u64,
    max_attempts: u8,
    deliveries: BTreeMap<u64, OutboundDelivery>,
}

impl OutboundWebhookEngine {
    pub fn new(max_attempts: u8) -> Result<Self, ModuleError> {
        if max_attempts == 0 { return Err(ModuleError::InvalidInput("max_attempts must be > 0.".into())); }
        Ok(Self { next_id: 1, max_attempts, deliveries: BTreeMap::new() })
    }

    pub fn enqueue(&mut self, target_url: &str, event_type: &str) -> Result<u64, ModuleError> {
        if !target_url.starts_with("https://") {
            return Err(ModuleError::InvalidInput("Webhook target must use https://.".into()));
        }
        require_non_empty(event_type, "event_type")?;
        let id = self.next_id;
        self.next_id += 1;
        self.deliveries.insert(id, OutboundDelivery { id, target_url: target_url.to_string(), event_type: event_type.to_string(), attempts: 0, status: DeliveryStatus::Pending });
        Ok(id)
    }

    pub fn record_attempt(&mut self, id: u64, ok: bool) -> Result<DeliveryStatus, ModuleError> {
        let d = self.deliveries.get_mut(&id).ok_or_else(|| ModuleError::NotFound("Delivery not found.".into()))?;
        if d.status != DeliveryStatus::Pending {
            return Err(ModuleError::InvalidInput("Delivery already finalized.".into()));
        }
        d.attempts += 1;
        if ok {
            d.status = DeliveryStatus::Delivered;
        } else if d.attempts >= self.max_attempts {
            d.status = DeliveryStatus::Failed;
        }
        Ok(d.status)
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
    fn validates_https_and_tracks_delivery_retries() {
        let mut wh = OutboundWebhookEngine::new(2).unwrap();
        assert!(wh.enqueue("http://insecure.local", "tx").is_err());
        let id = wh.enqueue("https://hooks.example.com/ev", "tx").unwrap();
        assert_eq!(wh.record_attempt(id, false).unwrap(), DeliveryStatus::Pending);
        assert_eq!(wh.record_attempt(id, true).unwrap(), DeliveryStatus::Delivered);
        assert!(wh.record_attempt(id, false).is_err());
    }
}
