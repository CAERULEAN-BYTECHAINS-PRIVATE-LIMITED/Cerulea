use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "chat",
    title: "Chat and Messaging",
    raw_category: "comms-engagement",
    domain: DappDomain::CommsEngagement,
    division: None,
    blurb: "Direct messages and channels with moderation.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["Chat"];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChatMessage {
    pub id: u64,
    pub channel_id: String,
    pub sender: String,
    pub body: String,
    pub sent_at: u64,
    pub deleted: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Channel {
    pub channel_id: String,
    pub name: String,
    pub creator: String,
    pub members: BTreeSet<String>,
    pub moderators: BTreeSet<String>,
    pub muted: BTreeMap<String, u64>,
    pub messages: Vec<ChatMessage>,
}

/// Production-grade Chat & Messaging engine with channels/DMs, membership,
/// moderator RBAC, timed mutes, message deletion, pagination, and validation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChatEngine {
    next_msg_id: u64,
    max_body_len: usize,
    channels: BTreeMap<String, Channel>,
}

impl ChatEngine {
    pub fn new(max_body_len: usize) -> Result<Self, ModuleError> {
        if max_body_len == 0 { return Err(ModuleError::InvalidInput("max_body_len must be > 0.".into())); }
        Ok(Self { next_msg_id: 1, max_body_len, channels: BTreeMap::new() })
    }

    pub fn create_channel(&mut self, creator: &str, channel_id: &str, name: &str) -> Result<(), ModuleError> {
        require_non_empty(creator, "creator")?;
        require_non_empty(channel_id, "channel_id")?;
        require_non_empty(name, "name")?;
        if self.channels.contains_key(channel_id) {
            return Err(ModuleError::AlreadyExists("Channel already exists.".into()));
        }
        let mut members = BTreeSet::new();
        members.insert(creator.to_string());
        let mut moderators = BTreeSet::new();
        moderators.insert(creator.to_string());
        self.channels.insert(channel_id.to_string(), Channel {
            channel_id: channel_id.to_string(),
            name: name.to_string(),
            creator: creator.to_string(),
            members,
            moderators,
            muted: BTreeMap::new(),
            messages: Vec::new(),
        });
        Ok(())
    }

    pub fn join_channel(&mut self, channel_id: &str, account: &str) -> Result<(), ModuleError> {
        require_non_empty(account, "account")?;
        let ch = self.channels.get_mut(channel_id).ok_or_else(|| ModuleError::NotFound("Channel not found.".into()))?;
        ch.members.insert(account.to_string());
        Ok(())
    }

    pub fn mute_member(&mut self, caller: &str, channel_id: &str, target: &str, until: u64) -> Result<(), ModuleError> {
        let ch = self.channels.get_mut(channel_id).ok_or_else(|| ModuleError::NotFound("Channel not found.".into()))?;
        if !ch.moderators.contains(caller) {
            return Err(ModuleError::Unauthorized("Moderator role required.".into()));
        }
        ch.muted.insert(target.to_string(), until);
        Ok(())
    }

    pub fn send_message(&mut self, sender: &str, channel_id: &str, body: &str, now: u64) -> Result<u64, ModuleError> {
        require_non_empty(body, "body")?;
        if body.len() > self.max_body_len {
            return Err(ModuleError::LimitExceeded { current: body.len() as u128, limit: self.max_body_len as u128 });
        }
        let ch = self.channels.get_mut(channel_id).ok_or_else(|| ModuleError::NotFound("Channel not found.".into()))?;
        if !ch.members.contains(sender) {
            return Err(ModuleError::Unauthorized("Sender is not a channel member.".into()));
        }
        if let Some(&muted_until) = ch.muted.get(sender) {
            if now <= muted_until {
                return Err(ModuleError::Unauthorized("Sender is muted in this channel.".into()));
            }
        }
        let id = self.next_msg_id;
        self.next_msg_id += 1;
        ch.messages.push(ChatMessage {
            id,
            channel_id: channel_id.to_string(),
            sender: sender.to_string(),
            body: body.to_string(),
            sent_at: now,
            deleted: false,
        });
        Ok(id)
    }

    pub fn delete_message(&mut self, caller: &str, channel_id: &str, msg_id: u64) -> Result<(), ModuleError> {
        let ch = self.channels.get_mut(channel_id).ok_or_else(|| ModuleError::NotFound("Channel not found.".into()))?;
        let is_mod = ch.moderators.contains(caller);
        let msg = ch.messages.iter_mut().find(|m| m.id == msg_id).ok_or_else(|| ModuleError::NotFound("Message not found.".into()))?;
        if caller != msg.sender && !is_mod {
            return Err(ModuleError::Unauthorized("Only author or moderator can delete.".into()));
        }
        msg.deleted = true;
        msg.body.clear();
        Ok(())
    }

    pub fn list_messages(&self, channel_id: &str, limit: usize) -> Result<Vec<&ChatMessage>, ModuleError> {
        let ch = self.channels.get(channel_id).ok_or_else(|| ModuleError::NotFound("Channel not found.".into()))?;
        Ok(ch.messages.iter().filter(|m| !m.deleted).rev().take(limit).collect())
    }
}

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec!["create_channel".into(), "join_channel".into(), "mute_member".into(), "send_message".into(), "delete_message".into()],
        params,
    }
}

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const CHAT_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "data", field_type: "json", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.action_names.len(), 5);
    }

    #[test]
    fn enforces_membership_mutes_length_and_moderation_delete() {
        let mut chat = ChatEngine::new(120).unwrap();
        chat.create_channel("mod1", "gen", "General").unwrap();
        assert!(chat.send_message("bob", "gen", "hi", 10).is_err());
        chat.join_channel("gen", "bob").unwrap();
        let m1 = chat.send_message("bob", "gen", "hello", 10).unwrap();
        assert_eq!(chat.list_messages("gen", 10).unwrap().len(), 1);

        chat.mute_member("mod1", "gen", "bob", 50).unwrap();
        assert!(chat.send_message("bob", "gen", "spam", 20).is_err());
        chat.send_message("bob", "gen", "after mute", 51).unwrap();

        chat.delete_message("mod1", "gen", m1).unwrap();
        assert_eq!(chat.list_messages("gen", 10).unwrap().len(), 1);
    }

    #[test]
    fn routes_storage_and_generates_sql_ddl() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "rec-1".into());
        row.insert("data".into(), "db-val".into());
        let (on_chain, local_db) = route_storage(CHAT_SCHEMA, &row);
        assert!(on_chain.is_empty());
        assert!(sql_ddl("chat_chat", CHAT_SCHEMA).contains("chat_chat"));
        assert!(!on_chain.contains_key("data"));
        assert_eq!(local_db.get("data").map(String::as_str), Some("db-val"));
    }
}
