use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "notifications",
    title: "Notifications",
    raw_category: "comms-engagement",
    domain: DappDomain::CommsEngagement,
    division: None,
    blurb: "In-app and push notifications for key events.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["Notification"];

pub use super::handlers::{NotificationInbox, NotificationRecord};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum NotificationChannel {
    InApp,
    Push,
    Email,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RichNotification {
    pub id: u64,
    pub recipient: String,
    pub channel: NotificationChannel,
    pub title: String,
    pub body: String,
    pub read: bool,
    pub created_at: u64,
    pub idempotency_key: Option<String>,
}

/// Production-grade Notification engine with per-recipient channel preferences,
/// idempotent dispatch, bulk mark-all-read, unread counts, and pagination.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct NotificationEngine {
    next_id: u64,
    muted_channels: BTreeMap<String, BTreeSet<NotificationChannel>>,
    seen_keys: BTreeSet<String>,
    items: BTreeMap<u64, RichNotification>,
    by_recipient: BTreeMap<String, Vec<u64>>,
}

impl NotificationEngine {
    pub fn new() -> Self {
        Self { next_id: 1, ..Self::default() }
    }

    pub fn set_channel_muted(&mut self, recipient: &str, channel: NotificationChannel, muted: bool) -> Result<(), ModuleError> {
        require_non_empty(recipient, "recipient")?;
        let set = self.muted_channels.entry(recipient.to_string()).or_default();
        if muted { set.insert(channel); } else { set.remove(&channel); }
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    pub fn send(
        &mut self,
        recipient: &str,
        channel: NotificationChannel,
        title: &str,
        body: &str,
        now: u64,
        idempotency_key: Option<&str>,
    ) -> Result<Option<u64>, ModuleError> {
        require_non_empty(recipient, "recipient")?;
        require_non_empty(title, "title")?;
        require_non_empty(body, "body")?;
        if let Some(key) = idempotency_key {
            require_non_empty(key, "idempotency_key")?;
            if !self.seen_keys.insert(key.to_string()) {
                return Ok(None);
            }
        }
        if self.muted_channels.get(recipient).map(|s| s.contains(&channel)).unwrap_or(false) {
            return Ok(None);
        }
        let id = self.next_id;
        self.next_id += 1;
        self.items.insert(id, RichNotification {
            id,
            recipient: recipient.to_string(),
            channel,
            title: title.to_string(),
            body: body.to_string(),
            read: false,
            created_at: now,
            idempotency_key: idempotency_key.map(|s| s.to_string()),
        });
        self.by_recipient.entry(recipient.to_string()).or_default().push(id);
        Ok(Some(id))
    }

    pub fn mark_read(&mut self, recipient: &str, id: u64) -> Result<(), ModuleError> {
        let item = self.items.get_mut(&id).ok_or_else(|| ModuleError::NotFound("Notification not found.".into()))?;
        if item.recipient != recipient {
            return Err(ModuleError::Unauthorized("Cannot modify another recipient's notification.".into()));
        }
        item.read = true;
        Ok(())
    }

    pub fn mark_all_read(&mut self, recipient: &str) -> usize {
        let mut updated = 0usize;
        if let Some(ids) = self.by_recipient.get(recipient) {
            for id in ids {
                if let Some(item) = self.items.get_mut(id) {
                    if !item.read {
                        item.read = true;
                        updated += 1;
                    }
                }
            }
        }
        updated
    }

    pub fn unread_count(&self, recipient: &str) -> usize {
        self.by_recipient
            .get(recipient)
            .map(|ids| ids.iter().filter_map(|id| self.items.get(id)).filter(|i| !i.read).count())
            .unwrap_or(0)
    }

    pub fn inbox(&self, recipient: &str, limit: usize) -> Vec<&RichNotification> {
        self.by_recipient
            .get(recipient)
            .map(|ids| ids.iter().rev().take(limit).filter_map(|id| self.items.get(id)).collect())
            .unwrap_or_default()
    }
}

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec!["send".into(), "mark_read".into(), "mark_all_read".into(), "set_channel_muted".into()],
        params,
    }
}

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const NOTIFICATIONS_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "userId", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "type", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "data", field_type: "json", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "readAt", field_type: "datetime", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "createdAt", field_type: "datetime", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.collection_names.len(), 1);
        assert_eq!(frag.action_names.len(), 4);
    }

    #[test]
    fn deduplicates_respects_channel_mutes_and_marks_read() {
        let mut eng = NotificationEngine::new();
        let id = eng.send("alice", NotificationChannel::InApp, "Tx", "Done", 10, Some("k1")).unwrap().unwrap();
        assert_eq!(eng.send("alice", NotificationChannel::InApp, "Tx", "Done", 11, Some("k1")).unwrap(), None);
        eng.set_channel_muted("alice", NotificationChannel::Push, true).unwrap();
        assert_eq!(eng.send("alice", NotificationChannel::Push, "Alert", "Body", 12, None).unwrap(), None);
        assert!(eng.mark_read("bob", id).is_err());
        assert_eq!(eng.unread_count("alice"), 1);
        eng.send("alice", NotificationChannel::InApp, "Reward", "+10", 13, None).unwrap();
        assert_eq!(eng.mark_all_read("alice"), 2);
        assert_eq!(eng.unread_count("alice"), 0);
        assert_eq!(eng.inbox("alice", 1).len(), 1);
    }

    #[test]
    fn routes_storage_and_generates_sql_ddl() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "rec-1".into());
        row.insert("userId".into(), "db-val".into());
        let (on_chain, local_db) = route_storage(NOTIFICATIONS_SCHEMA, &row);
        assert!(on_chain.is_empty());
        assert!(sql_ddl("notifications", NOTIFICATIONS_SCHEMA).contains("notifications"));
        assert!(!on_chain.contains_key("userId"));
        assert_eq!(local_db.get("userId").map(String::as_str), Some("db-val"));
    }
}
