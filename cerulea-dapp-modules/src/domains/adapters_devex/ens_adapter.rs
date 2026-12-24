use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "ens-adapter",
    title: "ENS Adapter",
    raw_category: "integrations",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Resolve and display ENS names and avatars.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by ens-adapter.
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
pub struct EnsRecord {
    pub name: String,
    pub address: String,
    pub avatar: Option<String>,
}

/// ENS name resolution adapter with forward/reverse mapping and normalization.
#[derive(Debug, Default)]
pub struct EnsAdapterEngine {
    forward: BTreeMap<String, EnsRecord>,
    reverse: BTreeMap<String, String>,
}

impl EnsAdapterEngine {
    pub fn register(&mut self, name: &str, address: &str, avatar: Option<String>) -> Result<(), ModuleError> {
        let norm = name.trim().to_lowercase();
        if !norm.ends_with(".eth") || norm.len() < 5 {
            return Err(ModuleError::InvalidInput("ENS name must end with '.eth'.".into()));
        }
        require_non_empty(address, "address")?;
        let addr_norm = address.trim().to_lowercase();
        self.reverse.insert(addr_norm.clone(), norm.clone());
        self.forward.insert(norm.clone(), EnsRecord { name: norm, address: addr_norm, avatar });
        Ok(())
    }

    pub fn resolve(&self, name: &str) -> Option<&EnsRecord> {
        self.forward.get(&name.trim().to_lowercase())
    }

    pub fn reverse_lookup(&self, address: &str) -> Option<&str> {
        self.reverse.get(&address.trim().to_lowercase()).map(|s| s.as_str())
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
    fn resolves_forward_and_reverse_ens_names() {
        let mut ens = EnsAdapterEngine::default();
        assert!(ens.register("alice.com", "0x1", None).is_err());
        ens.register("Alice.ETH", "0xAbC", None).unwrap();
        assert_eq!(ens.resolve("alice.eth").unwrap().address, "0xabc");
        assert_eq!(ens.reverse_lookup("0xABC"), Some("alice.eth"));
    }
}
