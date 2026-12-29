use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "ent-sso",
    title: "SSO / SCIM Gateway",
    raw_category: "Enterprise",
    domain: "enterprise",
    division: Some("enterprise"),
    blurb: "SAML single sign-on with automated user provisioning and de-provisioning.",
    depends_on: &["rbac-approval-workflows"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Sso Scim Gateway"];
pub const ACTIONS: &[&str] = &["provision_user", "deprovision_user", "authenticate_saml"];

pub const SCIM_USER_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "external_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "active", field_type: "boolean", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "email", field_type: "string", storage: FieldStorage::Database, required: true, unique: true, private: true },
    FieldSchema { name: "groups_json", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: true },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ScimUser {
    pub external_id: String,
    pub email: String,
    pub groups: BTreeSet<String>,
    pub active: bool,
}

/// SCIM directory and SAML SSO subject mapping engine supporting automated
/// user provisioning, group sync, and instant de-provisioning.
pub struct SsoScimGatewayEngine {
    scim_admin: String,
    users: BTreeMap<String, ScimUser>,
    email_index: BTreeMap<String, String>,
}

impl SsoScimGatewayEngine {
    pub fn new(scim_admin: &str) -> Result<Self, EnterpriseError> {
        if scim_admin.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("scim_admin is required".into()));
        }
        Ok(Self {
            scim_admin: scim_admin.to_string(),
            users: BTreeMap::new(),
            email_index: BTreeMap::new(),
        })
    }

    pub fn provision_user(
        &mut self,
        caller: &str,
        external_id: &str,
        email: &str,
        groups: &[&str],
    ) -> Result<(), EnterpriseError> {
        if caller != self.scim_admin {
            return Err(EnterpriseError::Unauthorized("only SCIM admin can provision users".into()));
        }
        let norm_email = email.to_ascii_lowercase();
        if external_id.trim().is_empty() || !norm_email.contains('@') {
            return Err(EnterpriseError::InvalidInput("valid external_id and email required".into()));
        }
        if self.users.contains_key(external_id) {
            return Err(EnterpriseError::AlreadyExists(external_id.into()));
        }
        self.email_index.insert(norm_email.clone(), external_id.to_string());
        self.users.insert(
            external_id.to_string(),
            ScimUser {
                external_id: external_id.to_string(),
                email: norm_email,
                groups: groups.iter().map(|g| (*g).to_string()).collect(),
                active: true,
            },
        );
        Ok(())
    }

    pub fn deprovision_user(&mut self, caller: &str, external_id: &str) -> Result<(), EnterpriseError> {
        if caller != self.scim_admin {
            return Err(EnterpriseError::Unauthorized("only SCIM admin can deprovision users".into()));
        }
        let u = self
            .users
            .get_mut(external_id)
            .ok_or_else(|| EnterpriseError::NotFound(external_id.into()))?;
        u.active = false;
        Ok(())
    }

    pub fn authenticate_saml(&self, email: &str) -> Result<&ScimUser, EnterpriseError> {
        let norm = email.to_ascii_lowercase();
        let ext_id = self
            .email_index
            .get(&norm)
            .ok_or_else(|| EnterpriseError::NotFound("unknown SAML subject".into()))?;
        let user = &self.users[ext_id];
        if !user.active {
            return Err(EnterpriseError::Restricted("user is deprovisioned".into()));
        }
        Ok(user)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn provisions_authenticates_and_deprovisions_users() {
        let mut gw = SsoScimGatewayEngine::new("idp_sync").unwrap();
        gw.provision_user("idp_sync", "u_1", "Alice@Corp.com", &["ops"]).unwrap();
        assert!(gw.authenticate_saml("alice@corp.com").is_ok());
        gw.deprovision_user("idp_sync", "u_1").unwrap();
        assert!(matches!(
            gw.authenticate_saml("alice@corp.com"),
            Err(EnterpriseError::Restricted(_))
        ));
    }
}
