use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "developer-portal",
    title: "Developer Portal & API Keys",
    raw_category: "DevEx",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Issue API keys and docs for partners.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by developer-portal.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use std::collections::BTreeSet;

use crate::types::ModuleError;
use crate::validator::require_non_empty;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PortalApiKey {
    pub key_id: String,
    pub owner: String,
    pub scopes: BTreeSet<String>,
    pub revoked: bool,
    pub usage_count: u64,
}

/// Developer portal API key manager with scopes, revocation, and usage metering.
#[derive(Debug, Default)]
pub struct DeveloperPortalEngine {
    keys: BTreeMap<String, PortalApiKey>,
}

impl DeveloperPortalEngine {
    pub fn issue_key(&mut self, key_id: &str, owner: &str, scopes: &[&str]) -> Result<(), ModuleError> {
        require_non_empty(key_id, "key_id")?;
        require_non_empty(owner, "owner")?;
        if scopes.is_empty() { return Err(ModuleError::InvalidInput("At least one scope required.".into())); }
        if self.keys.contains_key(key_id) { return Err(ModuleError::AlreadyExists("Key already exists.".into())); }
        self.keys.insert(key_id.to_string(), PortalApiKey {
            key_id: key_id.to_string(),
            owner: owner.to_string(),
            scopes: scopes.iter().map(|s| (*s).to_string()).collect(),
            revoked: false,
            usage_count: 0,
        });
        Ok(())
    }

    pub fn authorize(&mut self, key_id: &str, required_scope: &str) -> Result<u64, ModuleError> {
        let key = self.keys.get_mut(key_id).ok_or_else(|| ModuleError::Unauthorized("Unknown API key.".into()))?;
        if key.revoked { return Err(ModuleError::Unauthorized("API key revoked.".into())); }
        if !key.scopes.contains(required_scope) { return Err(ModuleError::Unauthorized("Missing required scope.".into())); }
        key.usage_count += 1;
        Ok(key.usage_count)
    }

    pub fn revoke_key(&mut self, caller: &str, key_id: &str) -> Result<(), ModuleError> {
        let key = self.keys.get_mut(key_id).ok_or_else(|| ModuleError::NotFound("Key not found.".into()))?;
        if key.owner != caller { return Err(ModuleError::Unauthorized("Only key owner can revoke.".into())); }
        key.revoked = true;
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
        assert_eq!(frag.domain, DappDomain::AdaptersDevex);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn issues_meters_and_revokes_api_keys() {
        let mut portal = DeveloperPortalEngine::default();
        portal.issue_key("k1", "alice", &["read"]).unwrap();
        assert_eq!(portal.authorize("k1", "read").unwrap(), 1);
        assert!(portal.authorize("k1", "write").is_err());
        assert!(portal.revoke_key("bob", "k1").is_err());
        portal.revoke_key("alice", "k1").unwrap();
        assert!(portal.authorize("k1", "read").is_err());
    }
}
