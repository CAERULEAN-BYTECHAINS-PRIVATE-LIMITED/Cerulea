use std::collections::BTreeMap;

use crate::types::ModuleError;

#[derive(Debug, Default)]
pub struct RateLimiter {
    buckets: BTreeMap<String, (u64, u64)>,
}

impl RateLimiter {
    pub fn check(&mut self, key: &str, limit: u64, now: u64, window: u64) -> bool {
        let entry = self.buckets.entry(key.to_string()).or_insert((0, now + window));
        if now >= entry.1 {
            *entry = (0, now + window);
        }
        if entry.0 >= limit {
            return false;
        }
        entry.0 += 1;
        true
    }
}

#[derive(Debug, Default)]
pub struct AuditTrail {
    pub entries: Vec<(u64, String, String)>,
}

impl AuditTrail {
    pub fn append(&mut self, actor: &str, action: &str) -> Result<u64, ModuleError> {
        if actor.trim().is_empty() || action.trim().is_empty() {
            return Err(ModuleError::InvalidInput("actor and action are required".into()));
        }
        let seq = (self.entries.len() as u64) + 1;
        self.entries.push((seq, actor.to_string(), action.to_string()));
        Ok(seq)
    }
}

#[derive(Debug, Default)]
pub struct AnalyticsCounters {
    counts: BTreeMap<String, u64>,
}

impl AnalyticsCounters {
    pub fn increment(&mut self, event: &str) -> u64 {
        let entry = self.counts.entry(event.to_string()).or_insert(0);
        *entry += 1;
        *entry
    }

    pub fn get(&self, event: &str) -> u64 {
        self.counts.get(event).copied().unwrap_or(0)
    }
}
