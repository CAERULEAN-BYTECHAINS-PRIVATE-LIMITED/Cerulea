use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "org-accounts",
    title: "Organization Accounts",
    raw_category: "identity-access",
    domain: DappDomain::IdentityAccess,
    division: None,
    blurb: "Team workspaces, members, and shared resources.",
    depends_on: &["wallet-auth"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by org-accounts.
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
pub struct Organization {
    pub org_id: String,
    pub name: String,
    pub owner_id: String,
    pub members: BTreeMap<String, String>,
}

#[derive(Debug, Default)]
pub struct OrgAccountsState {
    orgs: BTreeMap<String, Organization>,
}

impl OrgAccountsState {
    pub fn create_org(&mut self, org_id: &str, name: &str, owner_id: &str) -> Result<(), ModuleError> {
        require_non_empty(org_id, "org_id")?;
        require_non_empty(name, "name")?;
        require_non_empty(owner_id, "owner_id")?;
        if self.orgs.contains_key(org_id) {
            return Err(ModuleError::AlreadyExists(format!("Organization '{org_id}' exists")));
        }
        let mut members = BTreeMap::new();
        members.insert(owner_id.to_string(), "owner".to_string());
        self.orgs.insert(
            org_id.to_string(),
            Organization {
                org_id: org_id.to_string(),
                name: name.to_string(),
                owner_id: owner_id.to_string(),
                members,
            },
        );
        Ok(())
    }

    pub fn add_member(&mut self, org_id: &str, account_id: &str, role: &str) -> Result<(), ModuleError> {
        require_non_empty(account_id, "account_id")?;
        require_non_empty(role, "role")?;
        let org = self
            .orgs
            .get_mut(org_id)
            .ok_or_else(|| ModuleError::NotFound("Organization not found".into()))?;
        org.members.insert(account_id.to_string(), role.to_string());
        Ok(())
    }

    pub fn remove_member(&mut self, org_id: &str, account_id: &str) -> Result<(), ModuleError> {
        let org = self
            .orgs
            .get_mut(org_id)
            .ok_or_else(|| ModuleError::NotFound("Organization not found".into()))?;
        if org.owner_id == account_id {
            return Err(ModuleError::Unauthorized("Cannot remove organization owner".into()));
        }
        org.members
            .remove(account_id)
            .ok_or_else(|| ModuleError::NotFound("Member not found".into()))?;
        Ok(())
    }

    pub fn member_role(&self, org_id: &str, account_id: &str) -> Option<&str> {
        self.orgs
            .get(org_id)
            .and_then(|o| o.members.get(account_id))
            .map(|s| s.as_str())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::IdentityAccess);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn manages_org_members_and_protects_owner() {
        let mut state = OrgAccountsState::default();
        state.create_org("org_1", "Acme", "alice").unwrap();
        state.add_member("org_1", "bob", "editor").unwrap();
        assert_eq!(state.member_role("org_1", "bob"), Some("editor"));
        assert!(state.remove_member("org_1", "alice").is_err());
        state.remove_member("org_1", "bob").unwrap();
        assert_eq!(state.member_role("org_1", "bob"), None);
    }
}
