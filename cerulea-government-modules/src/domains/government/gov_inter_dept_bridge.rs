use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, GovError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "govt-interdept",
    title: "Inter-Department Transfer Bridge",
    raw_category: "Government",
    domain: "government",
    division: None,
    blurb: "Inter-Department Transfer Bridge for sovereign Government deployments.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];
pub const ACTIONS: &[&str] = &["allow_route", "revoke_route", "relay_message", "is_delivered"];

pub const RELAY_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "from_dept", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "to_dept", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "payload_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "payload_body", field_type: "text", storage: FieldStorage::Database, required: true, unique: false, private: true },
    FieldSchema { name: "relayed_at", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

/// Inter-department message relay enforcing authorized sender/recipient pairs and single delivery.
#[derive(Debug, Default)]
pub struct InterDeptBridge {
    allowed_routes: BTreeSet<(String, String)>,
    delivered: BTreeSet<String>,
}

impl InterDeptBridge {
    pub fn allow_route(&mut self, from_dept: &str, to_dept: &str) {
        self.allowed_routes.insert((from_dept.to_string(), to_dept.to_string()));
    }

    pub fn revoke_route(&mut self, from_dept: &str, to_dept: &str) -> bool {
        self.allowed_routes.remove(&(from_dept.to_string(), to_dept.to_string()))
    }

    pub fn relay(&mut self, msg_id: &str, from_dept: &str, to_dept: &str) -> Result<(), GovError> {
        if msg_id.trim().is_empty() {
            return Err(GovError::InvalidInput("msg_id required.".into()));
        }
        if !self.allowed_routes.contains(&(from_dept.to_string(), to_dept.to_string())) {
            return Err(GovError::Unauthorized("Department route not authorized.".into()));
        }
        if !self.delivered.insert(msg_id.to_string()) {
            return Err(GovError::AlreadyExists("Message already relayed.".into()));
        }
        Ok(())
    }

    pub fn is_delivered(&self, msg_id: &str) -> bool {
        self.delivered.contains(msg_id)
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
    fn authorizes_routes_blocks_replay_and_revokes() {
        let mut br = InterDeptBridge::default();
        assert!(br.relay("m1", "tax", "land").is_err());
        br.allow_route("tax", "land");
        br.relay("m1", "tax", "land").unwrap();
        assert!(br.is_delivered("m1"));
        assert!(br.relay("m1", "tax", "land").is_err());
        assert!(br.revoke_route("tax", "land"));
        assert!(br.relay("m2", "tax", "land").is_err());
    }

    #[test]
    fn keeps_payload_body_in_db_and_hash_on_chain() {
        let mut values = BTreeMap::new();
        values.insert("payload_hash".into(), "0xmsg1".into());
        values.insert("payload_body".into(), "confidential memo".into());
        let (on_chain, db) = route_storage(RELAY_SCHEMA, &values);
        assert_eq!(on_chain.get("payload_hash").map(String::as_str), Some("0xmsg1"));
        assert!(!on_chain.contains_key("payload_body"));
        assert_eq!(db.get("payload_hash").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert_eq!(db.get("payload_body").map(String::as_str), Some("confidential memo"));
    }
}
