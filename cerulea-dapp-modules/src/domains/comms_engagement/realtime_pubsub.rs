use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "realtime-pubsub",
    title: "Realtime Pub/Sub",
    raw_category: "Messaging & Realtime",
    domain: DappDomain::CommsEngagement,
    division: None,
    blurb: "Broadcast updates via WebSocket or SSE.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PubSubMessage {
    pub seq: u64,
    pub topic: String,
    pub payload: String,
    pub published_at: u64,
}

/// Production-grade Realtime Pub/Sub broker with topic subscriptions,
/// monotonic sequence numbers, bounded retention history, and cursor-based
/// catch-up reads (`since_seq`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PubSubBroker {
    next_seq: u64,
    max_history_per_topic: usize,
    subscribers: BTreeMap<String, BTreeSet<String>>,
    history: BTreeMap<String, Vec<PubSubMessage>>,
}

impl PubSubBroker {
    pub fn new(max_history_per_topic: usize) -> Result<Self, ModuleError> {
        if max_history_per_topic == 0 {
            return Err(ModuleError::InvalidInput("max_history_per_topic must be > 0.".into()));
        }
        Ok(Self {
            next_seq: 1,
            max_history_per_topic,
            subscribers: BTreeMap::new(),
            history: BTreeMap::new(),
        })
    }

    pub fn subscribe(&mut self, topic: &str, subscriber_id: &str) -> Result<(), ModuleError> {
        require_non_empty(topic, "topic")?;
        require_non_empty(subscriber_id, "subscriber_id")?;
        self.subscribers.entry(topic.to_string()).or_default().insert(subscriber_id.to_string());
        Ok(())
    }

    pub fn unsubscribe(&mut self, topic: &str, subscriber_id: &str) -> Result<(), ModuleError> {
        if let Some(set) = self.subscribers.get_mut(topic) {
            set.remove(subscriber_id);
        }
        Ok(())
    }

    pub fn subscriber_count(&self, topic: &str) -> usize {
        self.subscribers.get(topic).map(|s| s.len()).unwrap_or(0)
    }

    pub fn publish(&mut self, topic: &str, payload: &str, now: u64) -> Result<(u64, usize), ModuleError> {
        require_non_empty(topic, "topic")?;
        require_non_empty(payload, "payload")?;
        let seq = self.next_seq;
        self.next_seq += 1;
        let log = self.history.entry(topic.to_string()).or_default();
        log.push(PubSubMessage { seq, topic: topic.to_string(), payload: payload.to_string(), published_at: now });
        if log.len() > self.max_history_per_topic {
            let overflow = log.len() - self.max_history_per_topic;
            log.drain(0..overflow);
        }
        Ok((seq, self.subscriber_count(topic)))
    }

    pub fn read_since(&self, topic: &str, since_seq: u64) -> Vec<&PubSubMessage> {
        self.history
            .get(topic)
            .map(|log| log.iter().filter(|m| m.seq > since_seq).collect())
            .unwrap_or_default()
    }
}

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec!["subscribe".into(), "unsubscribe".into(), "publish".into(), "read_since".into()],
        params,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.action_names.len(), 4);
    }

    #[test]
    fn manages_subscriptions_retention_and_cursor_reads() {
        let mut broker = PubSubBroker::new(2).unwrap();
        broker.subscribe("blocks", "ws_1").unwrap();
        broker.subscribe("blocks", "ws_2").unwrap();
        let (s1, count1) = broker.publish("blocks", "b1", 10).unwrap();
        assert_eq!(count1, 2);
        let (s2, _) = broker.publish("blocks", "b2", 11).unwrap();
        let (s3, _) = broker.publish("blocks", "b3", 12).unwrap();
        assert_eq!(broker.read_since("blocks", s1).len(), 2);
        assert_eq!(broker.read_since("blocks", s2)[0].seq, s3);
        broker.unsubscribe("blocks", "ws_2").unwrap();
        assert_eq!(broker.subscriber_count("blocks"), 1);
    }
}
