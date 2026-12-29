use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, GovError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "govt-identity",
    title: "Citizen Identity Verification",
    raw_category: "Government",
    domain: "government",
    division: None,
    blurb: "Citizen Identity Verification for sovereign Government deployments.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];
pub const ACTIONS: &[&str] = &["enroll_citizen", "verify_commitment", "suspend_citizen", "reinstate_citizen"];

pub const CITIZEN_IDENTITY_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "citizen_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "commitment", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "active", field_type: "boolean", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "full_name", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: true },
    FieldSchema { name: "national_id_number", field_type: "string", storage: FieldStorage::Database, required: true, unique: true, private: true },
    FieldSchema { name: "phone", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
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
pub struct CitizenIdentity {
    pub citizen_id: String,
    pub commitment: String,
    pub active: bool,
}

/// Sovereign citizen identity registry storing hash commitments without exposing raw PII.
#[derive(Debug, Default)]
pub struct CitizenIdentityRegistry {
    records: BTreeMap<String, CitizenIdentity>,
}

impl CitizenIdentityRegistry {
    pub fn enroll(&mut self, citizen_id: &str, commitment: &str) -> Result<(), GovError> {
        if citizen_id.trim().is_empty() || commitment.trim().is_empty() {
            return Err(GovError::InvalidInput("citizen_id and commitment are required.".into()));
        }
        if self.records.contains_key(citizen_id) {
            return Err(GovError::AlreadyExists("Citizen already enrolled.".into()));
        }
        self.records.insert(
            citizen_id.to_string(),
            CitizenIdentity {
                citizen_id: citizen_id.to_string(),
                commitment: commitment.to_string(),
                active: true,
            },
        );
        Ok(())
    }

    pub fn suspend(&mut self, citizen_id: &str) -> Result<(), GovError> {
        let rec = self.records.get_mut(citizen_id).ok_or_else(|| GovError::NotFound("Citizen not found.".into()))?;
        rec.active = false;
        Ok(())
    }

    pub fn reinstate(&mut self, citizen_id: &str) -> Result<(), GovError> {
        let rec = self.records.get_mut(citizen_id).ok_or_else(|| GovError::NotFound("Citizen not found.".into()))?;
        rec.active = true;
        Ok(())
    }

    pub fn verify_commitment(&self, citizen_id: &str, commitment: &str) -> bool {
        self.records.get(citizen_id).map(|r| r.active && r.commitment == commitment).unwrap_or(false)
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
    fn enrolls_verifies_suspends_and_reinstates_citizen_commitment() {
        let mut reg = CitizenIdentityRegistry::default();
        reg.enroll("c1", "0xcomm1").unwrap();
        assert!(reg.verify_commitment("c1", "0xcomm1"));
        assert!(!reg.verify_commitment("c1", "0xbad"));
        reg.suspend("c1").unwrap();
        assert!(!reg.verify_commitment("c1", "0xcomm1"));
        reg.reinstate("c1").unwrap();
        assert!(reg.verify_commitment("c1", "0xcomm1"));
    }

    #[test]
    fn keeps_citizen_pii_in_db_and_commitment_on_chain() {
        let mut values = BTreeMap::new();
        values.insert("commitment".into(), "0xcomm1".into());
        values.insert("national_id_number".into(), "XXXX-1234".into());
        let (on_chain, db) = route_storage(CITIZEN_IDENTITY_SCHEMA, &values);
        assert_eq!(on_chain.get("commitment").map(String::as_str), Some("0xcomm1"));
        assert!(!on_chain.contains_key("national_id_number"));
        assert_eq!(db.get("commitment").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert_eq!(db.get("national_id_number").map(String::as_str), Some("XXXX-1234"));
    }
}
