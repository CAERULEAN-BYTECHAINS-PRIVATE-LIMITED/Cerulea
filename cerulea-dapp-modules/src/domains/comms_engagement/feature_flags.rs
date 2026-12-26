use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "feature-flags",
    title: "Feature Flags",
    raw_category: "comms-engagement",
    domain: DappDomain::CommsEngagement,
    division: None,
    blurb: "Roll out changes safely to segments.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FeatureFlag {
    pub key: String,
    pub enabled: bool,
    pub rollout_percent: u8,
    pub allowlist: BTreeSet<String>,
    pub denylist: BTreeSet<String>,
}

fn rollout_bucket(flag: &str, subject: &str) -> u8 {
    let mut buf = Vec::with_capacity(flag.len() + 1 + subject.len());
    buf.extend_from_slice(flag.as_bytes());
    buf.push(b':');
    buf.extend_from_slice(subject.as_bytes());
    (crate::crypto::sha256_u64(&buf) % 100) as u8
}

/// Production-grade Feature Flags engine with kill switch, denylist,
/// allowlist, deterministic percentage rollouts, and owner RBAC.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FeatureFlagsEngine {
    owner: String,
    flags: BTreeMap<String, FeatureFlag>,
}

impl FeatureFlagsEngine {
    pub fn new(owner: &str) -> Result<Self, ModuleError> {
        require_non_empty(owner, "owner")?;
        Ok(Self { owner: owner.to_string(), flags: BTreeMap::new() })
    }

    pub fn set_flag(&mut self, caller: &str, key: &str, enabled: bool, rollout_percent: u8) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        require_non_empty(key, "key")?;
        if rollout_percent > 100 { return Err(ModuleError::InvalidInput("rollout_percent must be 0..=100.".into())); }
        let entry = self.flags.entry(key.to_string()).or_insert_with(|| FeatureFlag {
            key: key.to_string(),
            enabled,
            rollout_percent,
            allowlist: BTreeSet::new(),
            denylist: BTreeSet::new(),
        });
        entry.enabled = enabled;
        entry.rollout_percent = rollout_percent;
        Ok(())
    }

    pub fn allow_subject(&mut self, caller: &str, key: &str, subject: &str) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        let flag = self.flags.get_mut(key).ok_or_else(|| ModuleError::NotFound("Flag not found.".into()))?;
        flag.denylist.remove(subject);
        flag.allowlist.insert(subject.to_string());
        Ok(())
    }

    pub fn deny_subject(&mut self, caller: &str, key: &str, subject: &str) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        let flag = self.flags.get_mut(key).ok_or_else(|| ModuleError::NotFound("Flag not found.".into()))?;
        flag.allowlist.remove(subject);
        flag.denylist.insert(subject.to_string());
        Ok(())
    }

    pub fn is_enabled(&self, key: &str, subject: &str) -> bool {
        let Some(flag) = self.flags.get(key) else { return false };
        if !flag.enabled { return false; }
        if flag.denylist.contains(subject) { return false; }
        if flag.allowlist.contains(subject) { return true; }
        if flag.rollout_percent == 100 { return true; }
        if flag.rollout_percent == 0 { return false; }
        rollout_bucket(key, subject) < flag.rollout_percent
    }
}

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec!["set_flag".into(), "allow_subject".into(), "deny_subject".into(), "is_enabled".into()],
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
    fn enforces_kill_switch_allow_deny_and_percentage() {
        let mut ff = FeatureFlagsEngine::new("owner").unwrap();
        assert!(ff.set_flag("owner", "beta", true, 101).is_err());
        ff.set_flag("owner", "beta", true, 0).unwrap();
        assert!(!ff.is_enabled("beta", "alice"));
        ff.allow_subject("owner", "beta", "alice").unwrap();
        assert!(ff.is_enabled("beta", "alice"));
        ff.set_flag("owner", "beta", true, 100).unwrap();
        ff.deny_subject("owner", "beta", "bob").unwrap();
        assert!(!ff.is_enabled("beta", "bob"));
        ff.set_flag("owner", "beta", false, 100).unwrap();
        assert!(!ff.is_enabled("beta", "alice"));
    }
}
