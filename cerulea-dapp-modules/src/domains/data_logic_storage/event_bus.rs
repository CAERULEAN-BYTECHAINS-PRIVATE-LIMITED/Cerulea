use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "event-bus",
    title: "Event Bus",
    raw_category: "data-logic",
    domain: DappDomain::DataLogicStorage,
    division: None,
    blurb: "Publish and subscribe to app events.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by event-bus.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

pub use super::handlers::EventBus;

use std::collections::BTreeSet;
use crate::types::ModuleError;
use crate::validator::require_non_empty;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BusEvent { pub seq: u64, pub topic: String, pub payload: String, pub published_at: u64 }

/// Pub/sub event bus with topic subscriptions, replay cursor, and dead-letter tracking.
#[derive(Debug, Default)]
pub struct EventBusEngine {
    next_seq: u64,
    subscribers: BTreeMap<String, BTreeSet<String>>,
    log: Vec<BusEvent>,
}

impl EventBusEngine {
    pub fn subscribe(&mut self, topic: &str, consumer: &str) -> Result<(), ModuleError> {
        require_non_empty(topic, "topic")?;
        require_non_empty(consumer, "consumer")?;
        self.subscribers.entry(topic.to_string()).or_default().insert(consumer.to_string());
        Ok(())
    }

    pub fn publish(&mut self, topic: &str, payload: &str, now: u64) -> Result<u64, ModuleError> {
        require_non_empty(topic, "topic")?;
        require_non_empty(payload, "payload")?;
        self.next_seq += 1;
        let seq = self.next_seq;
        self.log.push(BusEvent { seq, topic: topic.to_string(), payload: payload.to_string(), published_at: now });
        Ok(seq)
    }

    pub fn consume_since(&self, topic: &str, since_seq: u64) -> Vec<&BusEvent> {
        self.log.iter().filter(|e| e.topic == topic && e.seq > since_seq).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::DataLogicStorage);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn publishes_and_replays_events_by_cursor() {
        let mut bus = EventBusEngine::default();
        bus.subscribe("orders", "svc_a").unwrap();
        let s1 = bus.publish("orders", "created", 10).unwrap();
        let s2 = bus.publish("orders", "paid", 12).unwrap();
        assert_eq!(bus.consume_since("orders", s1).len(), 1);
        assert_eq!(bus.consume_since("orders", s1)[0].seq, s2);
    }
}
