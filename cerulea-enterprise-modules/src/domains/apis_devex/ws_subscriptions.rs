use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "ws-subscriptions",
    title: "WebSocket Subscriptions",
    raw_category: "apis-devex",
    domain: "apis_devex",
    division: None,
    blurb: "Subscribe to new blocks, logs, and events.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];
pub const ACTIONS: &[&str] = &["subscribe", "unsubscribe", "publish", "active_count"];

pub const SUBSCRIPTION_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "sub_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "client_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "topic", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "address_filter", field_type: "string", storage: FieldStorage::OnChain, required: false, unique: false, private: false },
    FieldSchema { name: "delivered_count", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum SubscriptionTopic {
    NewHeads,
    Logs,
    PendingTransactions,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Subscription {
    pub sub_id: String,
    pub client_id: String,
    pub topic: SubscriptionTopic,
    pub address_filter: Option<String>,
    pub delivered_count: u64,
}

/// Manages WebSocket subscription lifecycles, per-client subscription quotas,
/// topic/address filtering, and deterministic fan-out delivery.
pub struct WsSubscriptionEngine {
    max_per_client: usize,
    subscriptions: BTreeMap<String, Subscription>,
    next_seq: u64,
}

impl WsSubscriptionEngine {
    pub fn new(max_per_client: usize) -> Result<Self, EnterpriseError> {
        if max_per_client == 0 {
            return Err(EnterpriseError::InvalidInput("max_per_client must be positive".into()));
        }
        Ok(Self {
            max_per_client,
            subscriptions: BTreeMap::new(),
            next_seq: 1,
        })
    }

    pub fn subscribe(
        &mut self,
        client_id: &str,
        topic: SubscriptionTopic,
        address_filter: Option<&str>,
    ) -> Result<Subscription, EnterpriseError> {
        if client_id.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("client_id is required".into()));
        }
        let count = self
            .subscriptions
            .values()
            .filter(|s| s.client_id == client_id)
            .count();
        if count >= self.max_per_client {
            return Err(EnterpriseError::Restricted("client subscription quota reached".into()));
        }
        let sub_id = format!("sub_{:06}", self.next_seq);
        self.next_seq += 1;
        let sub = Subscription {
            sub_id: sub_id.clone(),
            client_id: client_id.to_string(),
            topic,
            address_filter: address_filter.map(|a| a.to_ascii_lowercase()),
            delivered_count: 0,
        };
        self.subscriptions.insert(sub_id, sub.clone());
        Ok(sub)
    }

    pub fn unsubscribe(&mut self, client_id: &str, sub_id: &str) -> Result<(), EnterpriseError> {
        let sub = self
            .subscriptions
            .get(sub_id)
            .ok_or_else(|| EnterpriseError::NotFound(sub_id.into()))?;
        if sub.client_id != client_id {
            return Err(EnterpriseError::Unauthorized("only subscriber can unsubscribe".into()));
        }
        self.subscriptions.remove(sub_id);
        Ok(())
    }

    /// Fans out an event to matching subscriptions and returns matching subscription IDs.
    pub fn publish(&mut self, topic: SubscriptionTopic, address: Option<&str>) -> Vec<String> {
        let norm_addr = address.map(|a| a.to_ascii_lowercase());
        let mut matched = Vec::new();
        for sub in self.subscriptions.values_mut() {
            if sub.topic != topic {
                continue;
            }
            if let Some(ref filter) = sub.address_filter {
                if norm_addr.as_deref() != Some(filter.as_str()) {
                    continue;
                }
            }
            sub.delivered_count += 1;
            matched.push(sub.sub_id.clone());
        }
        matched
    }

    pub fn active_count(&self) -> usize {
        self.subscriptions.len()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn filters_fanout_enforces_quota_and_unsubscribes() {
        let mut ws = WsSubscriptionEngine::new(2).unwrap();
        let s1 = ws.subscribe("c1", SubscriptionTopic::NewHeads, None).unwrap();
        let s2 = ws
            .subscribe("c1", SubscriptionTopic::Logs, Some("0xToken"))
            .unwrap();
        assert!(matches!(
            ws.subscribe("c1", SubscriptionTopic::PendingTransactions, None),
            Err(EnterpriseError::Restricted(_))
        ));

        let delivered = ws.publish(SubscriptionTopic::Logs, Some("0xtoken"));
        assert_eq!(delivered, vec![s2.sub_id.clone()]);
        assert!(ws.publish(SubscriptionTopic::Logs, Some("0xother")).is_empty());

        ws.unsubscribe("c1", &s1.sub_id).unwrap();
        assert_eq!(ws.active_count(), 1);
    }
}
