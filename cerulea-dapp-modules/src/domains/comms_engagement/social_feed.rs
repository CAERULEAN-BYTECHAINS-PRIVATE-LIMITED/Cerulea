use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "social-feed",
    title: "Social Feed",
    raw_category: "comms-engagement",
    domain: DappDomain::CommsEngagement,
    division: None,
    blurb: "Activity feeds and lightweight posts.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["Social Feed"];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FeedPost {
    pub id: u64,
    pub author: String,
    pub content: String,
    pub created_at: u64,
    pub deleted: bool,
    pub likes: BTreeSet<String>,
}

/// Production-grade Social Feed engine with post creation, max length guard,
/// follow graph, like toggle, author-checked deletion, and personalized timeline.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SocialFeedEngine {
    next_post_id: u64,
    max_content_len: usize,
    posts: BTreeMap<u64, FeedPost>,
    following: BTreeMap<String, BTreeSet<String>>,
}

impl SocialFeedEngine {
    pub fn new(max_content_len: usize) -> Result<Self, ModuleError> {
        if max_content_len == 0 {
            return Err(ModuleError::InvalidInput("max_content_len must be > 0.".into()));
        }
        Ok(Self { next_post_id: 1, max_content_len, posts: BTreeMap::new(), following: BTreeMap::new() })
    }

    pub fn publish_post(&mut self, author: &str, content: &str, now: u64) -> Result<u64, ModuleError> {
        require_non_empty(author, "author")?;
        require_non_empty(content, "content")?;
        if content.len() > self.max_content_len {
            return Err(ModuleError::LimitExceeded { current: content.len() as u128, limit: self.max_content_len as u128 });
        }
        let id = self.next_post_id;
        self.next_post_id += 1;
        self.posts.insert(id, FeedPost {
            id,
            author: author.to_string(),
            content: content.to_string(),
            created_at: now,
            deleted: false,
            likes: BTreeSet::new(),
        });
        Ok(id)
    }

    pub fn follow(&mut self, follower: &str, target: &str) -> Result<(), ModuleError> {
        require_non_empty(follower, "follower")?;
        require_non_empty(target, "target")?;
        if follower == target { return Err(ModuleError::InvalidInput("Cannot follow self.".into())); }
        self.following.entry(follower.to_string()).or_default().insert(target.to_string());
        Ok(())
    }

    pub fn toggle_like(&mut self, caller: &str, post_id: u64) -> Result<bool, ModuleError> {
        let post = self.posts.get_mut(&post_id).ok_or_else(|| ModuleError::NotFound("Post not found.".into()))?;
        if post.deleted { return Err(ModuleError::NotFound("Post deleted.".into())); }
        if post.likes.contains(caller) {
            post.likes.remove(caller);
            Ok(false)
        } else {
            post.likes.insert(caller.to_string());
            Ok(true)
        }
    }

    pub fn delete_post(&mut self, caller: &str, post_id: u64) -> Result<(), ModuleError> {
        let post = self.posts.get_mut(&post_id).ok_or_else(|| ModuleError::NotFound("Post not found.".into()))?;
        if post.author != caller { return Err(ModuleError::Unauthorized("Only author can delete post.".into())); }
        post.deleted = true;
        post.content.clear();
        Ok(())
    }

    pub fn timeline_for(&self, viewer: &str, limit: usize) -> Vec<&FeedPost> {
        let follows = self.following.get(viewer);
        self.posts
            .values()
            .rev()
            .filter(|p| !p.deleted && (p.author == viewer || follows.map(|s| s.contains(&p.author)).unwrap_or(false)))
            .take(limit)
            .collect()
    }
}

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec!["publish_post".into(), "follow".into(), "toggle_like".into(), "delete_post".into(), "timeline_for".into()],
        params,
    }
}

pub use crate::types::{FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER, route_storage, sql_ddl};

pub const SOCIAL_FEED_SCHEMA: &[FieldSchema] = &[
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
        assert_eq!(frag.collection_names.len(), 1);
        assert_eq!(frag.action_names.len(), 5);
    }

    #[test]
    fn publishes_follows_likes_and_builds_timeline() {
        let mut feed = SocialFeedEngine::new(280).unwrap();
        let p1 = feed.publish_post("alice", "Hello Cerulea", 10).unwrap();
        let _p2 = feed.publish_post("stranger", "Noise", 11).unwrap();
        feed.follow("bob", "alice").unwrap();
        assert!(feed.follow("bob", "bob").is_err());
        assert_eq!(feed.timeline_for("bob", 10).len(), 1);
        assert!(feed.toggle_like("bob", p1).unwrap());
        assert!(!feed.toggle_like("bob", p1).unwrap());
        assert!(feed.delete_post("bob", p1).is_err());
        feed.delete_post("alice", p1).unwrap();
        assert_eq!(feed.timeline_for("bob", 10).len(), 0);
    }

    #[test]
    fn routes_storage_and_generates_sql_ddl() {
        let mut row = BTreeMap::new();
        row.insert("id".into(), "rec-1".into());
        row.insert("data".into(), "db-val".into());
        let (on_chain, local_db) = route_storage(SOCIAL_FEED_SCHEMA, &row);
        assert!(on_chain.is_empty());
        assert!(sql_ddl("social_feed_social_feed", SOCIAL_FEED_SCHEMA).contains("social_feed_social_feed"));
        assert!(!on_chain.contains_key("data"));
        assert_eq!(local_db.get("data").map(String::as_str), Some("db-val"));
    }
}
