use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "aa-session-keys",
    title: "AA Session Keys",
    raw_category: "Wallets & Accounts",
    domain: DappDomain::WalletsPayments,
    division: None,
    blurb: "Short-lived session keys with spend and scope limits.",
    depends_on: &["wallet-auth"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by aa-session-keys.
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

#[derive(Debug, Clone)]
pub struct AaSessionKey {
    pub scopes: BTreeSet<String>,
    pub value_limit: u128,
    pub spent: u128,
    pub expires_at: u64,
}

impl AaSessionKey {
    pub fn consume(&mut self, scope: &str, value: u128, now: u64) -> Result<u128, ModuleError> {
        if now > self.expires_at {
            return Err(ModuleError::Expired("AA session key expired".into()));
        }
        if !self.scopes.contains(scope) {
            return Err(ModuleError::Unauthorized("Scope not allowed".into()));
        }
        let next = self.spent.saturating_add(value);
        if next > self.value_limit {
            return Err(ModuleError::LimitExceeded { current: next, limit: self.value_limit });
        }
        self.spent = next;
        Ok(self.value_limit - self.spent)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::WalletsPayments);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn enforces_aa_session_limits() {
        let mut sk = AaSessionKey { scopes: BTreeSet::from(["mint".into()]), value_limit: 50, spent: 0, expires_at: 100 };
        assert_eq!(sk.consume("mint", 20, 50).unwrap(), 30);
        assert!(sk.consume("mint", 40, 50).is_err());
    }
}
