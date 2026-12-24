use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "badges-achievements",
    title: "Badges and Achievements",
    raw_category: "tokens-assets",
    domain: DappDomain::TokensAssets,
    division: None,
    blurb: "Gamified badges for milestones and contributions.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BadgeDefinition {
    pub badge_id: String,
    pub title: String,
    pub points: u64,
    pub max_recipients: Option<u64>,
    pub awarded_count: u64,
    pub active: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BadgeAward {
    pub badge_id: String,
    pub account: String,
    pub awarded_by: String,
    pub awarded_at: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BadgeEvent {
    BadgeDefined { badge_id: String, points: u64 },
    BadgeAwarded { badge_id: String, account: String, points: u64 },
    BadgeRevoked { badge_id: String, account: String, by: String },
}

/// Production-grade Badges & Achievements engine with badge definitions,
/// issuer RBAC, recipient caps, duplicate prevention, point aggregation,
/// leaderboard ranking, revocation, and event log.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BadgeEngine {
    owner: String,
    issuers: BTreeSet<String>,
    definitions: BTreeMap<String, BadgeDefinition>,
    awards: BTreeMap<(String, String), BadgeAward>,
    points: BTreeMap<String, u64>,
    events: Vec<BadgeEvent>,
}

impl BadgeEngine {
    pub fn new(owner: &str) -> Result<Self, ModuleError> {
        require_non_empty(owner, "owner")?;
        let mut issuers = BTreeSet::new();
        issuers.insert(owner.to_string());
        Ok(Self {
            owner: owner.to_string(),
            issuers,
            definitions: BTreeMap::new(),
            awards: BTreeMap::new(),
            points: BTreeMap::new(),
            events: Vec::new(),
        })
    }

    pub fn grant_issuer(&mut self, caller: &str, issuer: &str) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        require_non_empty(issuer, "issuer")?;
        self.issuers.insert(issuer.to_string());
        Ok(())
    }

    pub fn define_badge(
        &mut self,
        caller: &str,
        badge_id: &str,
        title: &str,
        points: u64,
        max_recipients: Option<u64>,
    ) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        require_non_empty(badge_id, "badge_id")?;
        require_non_empty(title, "title")?;
        if self.definitions.contains_key(badge_id) {
            return Err(ModuleError::AlreadyExists(format!("Badge '{badge_id}' already defined.")));
        }
        self.definitions.insert(badge_id.to_string(), BadgeDefinition {
            badge_id: badge_id.to_string(),
            title: title.to_string(),
            points,
            max_recipients,
            awarded_count: 0,
            active: true,
        });
        self.events.push(BadgeEvent::BadgeDefined { badge_id: badge_id.to_string(), points });
        Ok(())
    }

    pub fn award(&mut self, caller: &str, badge_id: &str, account: &str, now: u64) -> Result<u64, ModuleError> {
        if !self.issuers.contains(caller) { return Err(ModuleError::Unauthorized("Issuer role required.".into())); }
        require_non_empty(account, "account")?;
        let def = self.definitions.get_mut(badge_id).ok_or_else(|| ModuleError::NotFound("Badge not defined.".into()))?;
        if !def.active { return Err(ModuleError::InvalidInput("Badge is inactive.".into())); }
        let key = (badge_id.to_string(), account.to_string());
        if self.awards.contains_key(&key) {
            return Err(ModuleError::AlreadyExists("Account already holds this badge.".into()));
        }
        if let Some(cap) = def.max_recipients {
            if def.awarded_count >= cap {
                return Err(ModuleError::LimitExceeded { current: u128::from(def.awarded_count) + 1, limit: u128::from(cap) });
            }
        }
        let pts = def.points;
        def.awarded_count += 1;
        self.awards.insert(key, BadgeAward {
            badge_id: badge_id.to_string(),
            account: account.to_string(),
            awarded_by: caller.to_string(),
            awarded_at: now,
        });
        let total = self.points.get(account).copied().unwrap_or(0).saturating_add(pts);
        self.points.insert(account.to_string(), total);
        self.events.push(BadgeEvent::BadgeAwarded { badge_id: badge_id.to_string(), account: account.to_string(), points: pts });
        Ok(total)
    }

    pub fn revoke(&mut self, caller: &str, badge_id: &str, account: &str) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        let key = (badge_id.to_string(), account.to_string());
        if self.awards.remove(&key).is_none() {
            return Err(ModuleError::NotFound("Badge award not found.".into()));
        }
        if let Some(def) = self.definitions.get_mut(badge_id) {
            def.awarded_count = def.awarded_count.saturating_sub(1);
            let next = self.points.get(account).copied().unwrap_or(0).saturating_sub(def.points);
            self.points.insert(account.to_string(), next);
        }
        self.events.push(BadgeEvent::BadgeRevoked { badge_id: badge_id.to_string(), account: account.to_string(), by: caller.to_string() });
        Ok(())
    }

    pub fn has_badge(&self, badge_id: &str, account: &str) -> bool {
        self.awards.contains_key(&(badge_id.to_string(), account.to_string()))
    }

    pub fn points_of(&self, account: &str) -> u64 {
        self.points.get(account).copied().unwrap_or(0)
    }

    pub fn leaderboard(&self, limit: usize) -> Vec<(&str, u64)> {
        let mut rows: Vec<(&str, u64)> = self.points.iter().map(|(k, &v)| (k.as_str(), v)).collect();
        rows.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(b.0)));
        rows.truncate(limit);
        rows
    }

    pub fn events(&self) -> &[BadgeEvent] { &self.events }
}

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec!["define_badge".into(), "award".into(), "revoke".into(), "grant_issuer".into()],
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
    fn tracks_caps_points_revocation_and_leaderboard() {
        let mut eng = BadgeEngine::new("owner").unwrap();
        eng.define_badge("owner", "og", "Early Builder", 100, Some(1)).unwrap();
        eng.define_badge("owner", "ship", "First Deploy", 50, None).unwrap();
        assert_eq!(eng.award("owner", "og", "alice", 10).unwrap(), 100);
        assert!(eng.award("owner", "og", "alice", 11).is_err());
        assert!(eng.award("owner", "og", "bob", 12).is_err());
        eng.award("owner", "ship", "bob", 13).unwrap();
        assert_eq!(eng.leaderboard(2), vec![("alice", 100), ("bob", 50)]);
        eng.revoke("owner", "og", "alice").unwrap();
        assert!(!eng.has_badge("og", "alice"));
        assert_eq!(eng.points_of("alice"), 0);
    }
}
