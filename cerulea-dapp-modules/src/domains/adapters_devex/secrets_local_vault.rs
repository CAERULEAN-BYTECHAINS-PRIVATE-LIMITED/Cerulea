use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "secrets-local-vault",
    title: "Secrets (Local Vault)",
    raw_category: "integrations",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Store API keys locally in development.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by secrets-local-vault.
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

/// Local secret vault storing versioned values with owner-only access and deletion.
#[derive(Debug, Default)]
pub struct LocalSecretsVault {
    owner: String,
    entries: BTreeMap<String, (u64, String)>,
}

impl LocalSecretsVault {
    pub fn new(owner: &str) -> Result<Self, ModuleError> {
        require_non_empty(owner, "owner")?;
        Ok(Self { owner: owner.to_string(), entries: BTreeMap::new() })
    }

    pub fn put(&mut self, caller: &str, key: &str, value: &str) -> Result<u64, ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Vault owner only.".into())); }
        require_non_empty(key, "key")?;
        require_non_empty(value, "value")?;
        let next_ver = self.entries.get(key).map(|(v, _)| v + 1).unwrap_or(1);
        self.entries.insert(key.to_string(), (next_ver, value.to_string()));
        Ok(next_ver)
    }

    pub fn get(&self, caller: &str, key: &str) -> Result<(u64, &str), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Vault owner only.".into())); }
        self.entries.get(key).map(|(v, val)| (*v, val.as_str())).ok_or_else(|| ModuleError::NotFound("Secret not found.".into()))
    }

    pub fn delete(&mut self, caller: &str, key: &str) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Vault owner only.".into())); }
        self.entries.remove(key).map(|_| ()).ok_or_else(|| ModuleError::NotFound("Secret not found.".into()))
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
    fn versions_and_protects_secrets_by_owner() {
        let mut vault = LocalSecretsVault::new("admin").unwrap();
        assert!(vault.put("eve", "API_KEY", "x").is_err());
        assert_eq!(vault.put("admin", "API_KEY", "v1").unwrap(), 1);
        assert_eq!(vault.put("admin", "API_KEY", "v2").unwrap(), 2);
        assert_eq!(vault.get("admin", "API_KEY").unwrap(), (2, "v2"));
        vault.delete("admin", "API_KEY").unwrap();
        assert!(vault.get("admin", "API_KEY").is_err());
    }
}
