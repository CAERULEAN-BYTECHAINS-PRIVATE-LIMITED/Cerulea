use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "notifications-center-ui",
    title: "Notifications Center UI",
    raw_category: "UI Kits",
    domain: DappDomain::NftMedia,
    division: None,
    blurb: "In-app inbox with filters, read states, and toasts.",
    depends_on: &["notifications"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub const ACTIONS: &[&str] = &[
    "push_item",
    "mark_read",
    "dismiss",
    "list_inbox",
    "unread_count",
];

/// Builds the Blueprint fragment contributed by notifications-center-ui.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

pub use crate::domains::comms_engagement::notifications::{NotificationChannel, NotificationEngine};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InboxItem {
    pub id: u64,
    pub recipient: String,
    pub category: String,
    pub title: String,
    pub body: String,
    pub read: bool,
    pub dismissed: bool,
    pub created_at: u64,
}

/// Stateful in-app notifications inbox UI model supporting categories, read states, and dismissals.
#[derive(Debug, Default)]
pub struct NotificationsCenterUiEngine {
    items: BTreeMap<u64, InboxItem>,
    next_id: u64,
}

impl NotificationsCenterUiEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn push_item(
        &mut self,
        recipient: &str,
        category: &str,
        title: &str,
        body: &str,
        now: u64,
    ) -> Result<InboxItem, ModuleError> {
        let recipient = recipient.trim();
        let title = title.trim();
        if recipient.is_empty() || title.is_empty() {
            return Err(ModuleError::InvalidInput("Recipient and title are required.".into()));
        }
        self.next_id += 1;
        let item = InboxItem {
            id: self.next_id,
            recipient: recipient.to_string(),
            category: category.trim().to_ascii_lowercase(),
            title: title.to_string(),
            body: body.trim().to_string(),
            read: false,
            dismissed: false,
            created_at: now,
        };
        self.items.insert(item.id, item.clone());
        Ok(item)
    }

    pub fn mark_read(&mut self, id: u64, recipient: &str) -> Result<(), ModuleError> {
        let item = self
            .items
            .get_mut(&id)
            .ok_or_else(|| ModuleError::NotFound(format!("Inbox item {id} not found.")))?;
        if item.recipient != recipient {
            return Err(ModuleError::Unauthorized("Cannot modify another user's notification.".into()));
        }
        item.read = true;
        Ok(())
    }

    pub fn dismiss(&mut self, id: u64, recipient: &str) -> Result<(), ModuleError> {
        let item = self
            .items
            .get_mut(&id)
            .ok_or_else(|| ModuleError::NotFound(format!("Inbox item {id} not found.")))?;
        if item.recipient != recipient {
            return Err(ModuleError::Unauthorized("Cannot dismiss another user's notification.".into()));
        }
        item.dismissed = true;
        Ok(())
    }

    pub fn list_inbox(
        &self,
        recipient: &str,
        category: Option<&str>,
        unread_only: bool,
        max_items: usize,
    ) -> Vec<&InboxItem> {
        let cat = category.map(|c| c.trim().to_ascii_lowercase());
        let mut rows: Vec<&InboxItem> = self
            .items
            .values()
            .filter(|i| {
                i.recipient == recipient
                    && !i.dismissed
                    && (!unread_only || !i.read)
                    && cat.as_deref().map(|c| c == i.category).unwrap_or(true)
            })
            .collect();
        rows.sort_by(|a, b| b.created_at.cmp(&a.created_at).then_with(|| b.id.cmp(&a.id)));
        if max_items > 0 {
            rows.truncate(max_items);
        }
        rows
    }

    pub fn unread_count(&self, recipient: &str) -> usize {
        self.items
            .values()
            .filter(|i| i.recipient == recipient && !i.dismissed && !i.read)
            .count()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::NftMedia);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
        assert!(!frag.action_names.is_empty());
    }

    #[test]
    fn feeds_notifications_center_unread_count() {
        let mut eng = NotificationEngine::new();
        eng.send("alice", NotificationChannel::InApp, "Mint", "Complete", 10, None).unwrap();
        assert_eq!(eng.unread_count("alice"), 1);
    }

    #[test]
    fn engine_manages_inbox_categories_read_and_dismiss() {
        let mut engine = NotificationsCenterUiEngine::new();
        let a = engine.push_item("alice", "security", "Login", "New session", 10).unwrap();
        let b = engine.push_item("alice", "billing", "Invoice", "Paid", 11).unwrap();
        assert_eq!(engine.unread_count("alice"), 2);
        engine.mark_read(a.id, "alice").unwrap();
        assert_eq!(engine.unread_count("alice"), 1);
        assert_eq!(engine.list_inbox("alice", Some("billing"), true, 10).len(), 1);
        assert!(engine.dismiss(b.id, "bob").is_err());
        engine.dismiss(b.id, "alice").unwrap();
        assert_eq!(engine.unread_count("alice"), 0);
    }
}
