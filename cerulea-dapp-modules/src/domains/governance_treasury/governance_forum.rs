use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "governance-forum",
    title: "Governance Forum & Discussions",
    raw_category: "DAOs & Governance",
    domain: DappDomain::GovernanceTreasury,
    division: None,
    blurb: "Debate and draft proposals with rich threads.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by governance-forum.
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

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ForumReply { pub author: String, pub body: String }

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ForumThread { pub id: String, pub author: String, pub title: String, pub locked: bool, pub replies: Vec<ForumReply> }

/// Governance discussion forum supporting threads, replies, and locking.
#[derive(Debug, Default)]
pub struct GovernanceForumEngine {
    threads: BTreeMap<String, ForumThread>,
}

impl GovernanceForumEngine {
    pub fn open_thread(&mut self, author: &str, id: &str, title: &str) -> Result<(), ModuleError> {
        require_non_empty(author, "author")?;
        require_non_empty(id, "id")?;
        require_non_empty(title, "title")?;
        if self.threads.contains_key(id) { return Err(ModuleError::AlreadyExists("Thread exists.".into())); }
        self.threads.insert(id.to_string(), ForumThread { id: id.to_string(), author: author.to_string(), title: title.to_string(), locked: false, replies: Vec::new() });
        Ok(())
    }

    pub fn reply(&mut self, thread_id: &str, author: &str, body: &str) -> Result<usize, ModuleError> {
        require_non_empty(author, "author")?;
        require_non_empty(body, "body")?;
        let t = self.threads.get_mut(thread_id).ok_or_else(|| ModuleError::NotFound("Thread not found.".into()))?;
        if t.locked { return Err(ModuleError::Unauthorized("Thread is locked.".into())); }
        t.replies.push(ForumReply { author: author.to_string(), body: body.to_string() });
        Ok(t.replies.len())
    }

    pub fn lock(&mut self, thread_id: &str) -> Result<(), ModuleError> {
        let t = self.threads.get_mut(thread_id).ok_or_else(|| ModuleError::NotFound("Thread not found.".into()))?;
        t.locked = true;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::GovernanceTreasury);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn manages_threads_replies_and_lock() {
        let mut f = GovernanceForumEngine::default();
        f.open_thread("alice", "rfc1", "Fee Model").unwrap();
        assert_eq!(f.reply("rfc1", "bob", "Looks good").unwrap(), 1);
        f.lock("rfc1").unwrap();
        assert!(f.reply("rfc1", "carol", "Late").is_err());
    }
}
