use std::collections::BTreeMap;

use crate::types::ModuleError;
use crate::validator::require_non_empty;

#[derive(Debug, Default)]
pub struct EventBus {
    topics: BTreeMap<String, Vec<String>>,
}

impl EventBus {
    pub fn publish(&mut self, topic: &str, payload: &str) -> Result<usize, ModuleError> {
        require_non_empty(topic, "topic")?;
        let queue = self.topics.entry(topic.to_string()).or_default();
        queue.push(payload.to_string());
        Ok(queue.len())
    }

    pub fn events(&self, topic: &str) -> &[String] {
        self.topics.get(topic).map(|v| v.as_slice()).unwrap_or(&[])
    }
}
