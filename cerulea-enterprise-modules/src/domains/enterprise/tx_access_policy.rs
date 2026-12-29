use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "tx-access-policy",
    title: "Transaction Access Policy",
    raw_category: "Enterprise",
    domain: "enterprise",
    division: Some("enterprise"),
    blurb: "Define which addresses or roles can submit which transaction types; enforce at the mempool level.",
    depends_on: &["mempool-policy"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Tx Access Policy"];
pub const ACTIONS: &[&str] = &["assign_role", "allow_role_tx", "allow_addr_tx", "set_denied", "check_submit"];

pub const TX_POLICY_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "subject_addr", field_type: "address", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "role_name", field_type: "string", storage: FieldStorage::OnChain, required: false, unique: false, private: false },
    FieldSchema { name: "tx_type", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "denied", field_type: "boolean", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "policy_note", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: false },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

/// Mempool-level transaction access policy engine binding addresses and roles
/// to permitted transaction types with explicit blocklist overrides.
pub struct TxAccessPolicyEngine {
    admin: String,
    roles_by_addr: BTreeMap<String, BTreeSet<String>>,
    allowed_tx_by_role: BTreeMap<String, BTreeSet<String>>,
    allowed_tx_by_addr: BTreeMap<String, BTreeSet<String>>,
    denied_addrs: BTreeSet<String>,
}

impl TxAccessPolicyEngine {
    pub fn new(admin: &str) -> Result<Self, EnterpriseError> {
        if admin.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("admin is required".into()));
        }
        Ok(Self {
            admin: admin.to_string(),
            roles_by_addr: BTreeMap::new(),
            allowed_tx_by_role: BTreeMap::new(),
            allowed_tx_by_addr: BTreeMap::new(),
            denied_addrs: BTreeSet::new(),
        })
    }

    pub fn assign_role(&mut self, caller: &str, address: &str, role: &str) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can assign roles".into()));
        }
        self.roles_by_addr
            .entry(address.to_ascii_lowercase())
            .or_default()
            .insert(role.to_ascii_lowercase());
        Ok(())
    }

    pub fn allow_role_tx(&mut self, caller: &str, role: &str, tx_type: &str) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can grant tx types".into()));
        }
        self.allowed_tx_by_role
            .entry(role.to_ascii_lowercase())
            .or_default()
            .insert(tx_type.to_ascii_lowercase());
        Ok(())
    }

    pub fn allow_addr_tx(&mut self, caller: &str, address: &str, tx_type: &str) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can grant address tx types".into()));
        }
        self.allowed_tx_by_addr
            .entry(address.to_ascii_lowercase())
            .or_default()
            .insert(tx_type.to_ascii_lowercase());
        Ok(())
    }

    pub fn set_denied(&mut self, caller: &str, address: &str, denied: bool) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can update deny list".into()));
        }
        let addr = address.to_ascii_lowercase();
        if denied {
            self.denied_addrs.insert(addr);
        } else {
            self.denied_addrs.remove(&addr);
        }
        Ok(())
    }

    pub fn check_submit(&self, address: &str, tx_type: &str) -> Result<(), EnterpriseError> {
        let addr = address.to_ascii_lowercase();
        let tx = tx_type.to_ascii_lowercase();
        if self.denied_addrs.contains(&addr) {
            return Err(EnterpriseError::Restricted(format!("address {addr} is denied")));
        }
        if self
            .allowed_tx_by_addr
            .get(&addr)
            .map(|s| s.contains(&tx))
            .unwrap_or(false)
        {
            return Ok(());
        }
        if let Some(roles) = self.roles_by_addr.get(&addr) {
            for role in roles {
                if self
                    .allowed_tx_by_role
                    .get(role)
                    .map(|s| s.contains(&tx))
                    .unwrap_or(false)
                {
                    return Ok(());
                }
            }
        }
        Err(EnterpriseError::Unauthorized(format!(
            "address {addr} is not permitted to submit {tx}"
        )))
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
    fn enforces_role_address_and_deny_rules() {
        let mut eng = TxAccessPolicyEngine::new("gov").unwrap();
        eng.assign_role("gov", "0xAlice", "treasury").unwrap();
        eng.allow_role_tx("gov", "treasury", "wire_transfer").unwrap();
        eng.allow_addr_tx("gov", "0xBot", "heartbeat").unwrap();

        assert!(eng.check_submit("0xalice", "wire_transfer").is_ok());
        assert!(eng.check_submit("0xbot", "heartbeat").is_ok());
        assert!(matches!(
            eng.check_submit("0xalice", "mint"),
            Err(EnterpriseError::Unauthorized(_))
        ));

        eng.set_denied("gov", "0xAlice", true).unwrap();
        assert!(matches!(
            eng.check_submit("0xalice", "wire_transfer"),
            Err(EnterpriseError::Restricted(_))
        ));
    }
}
