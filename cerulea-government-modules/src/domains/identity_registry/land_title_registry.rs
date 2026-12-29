use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, GovError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "land-title-registry",
    title: "Land Title Registry",
    raw_category: "Identity & Registry",
    domain: "identity_registry",
    division: Some("govt"),
    blurb: "Parcel ownership, liens, and transfers.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Land Title Registry"];
pub const ACTIONS: &[&str] = &["register_parcel", "transfer_title", "lock_parcel", "unlock_parcel", "owner_of"];

pub const LAND_PARCEL_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "parcel_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "owner", field_type: "address", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "area_sqm", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "deed_hash", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "locked", field_type: "boolean", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "owner_name", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
    FieldSchema { name: "street_address", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: true },
    FieldSchema { name: "encumbrance_notes", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: false },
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
pub struct Parcel {
    pub parcel_id: String,
    pub owner: String,
    pub area_sqm: u64,
    pub deed_hash: String,
    pub locked: bool,
}

#[derive(Debug, Default)]
pub struct LandCadastreRegistry {
    parcels: BTreeMap<String, Parcel>,
}

impl LandCadastreRegistry {
    pub fn register_parcel(
        &mut self,
        parcel_id: &str,
        owner: &str,
        area_sqm: u64,
        deed_hash: &str,
    ) -> Result<(), GovError> {
        if parcel_id.trim().is_empty() || owner.trim().is_empty() || area_sqm == 0 {
            return Err(GovError::InvalidInput("parcel_id, owner, and positive area_sqm required".into()));
        }
        if self.parcels.contains_key(parcel_id) {
            return Err(GovError::AlreadyExists(parcel_id.into()));
        }
        self.parcels.insert(
            parcel_id.to_string(),
            Parcel {
                parcel_id: parcel_id.to_string(),
                owner: owner.to_string(),
                area_sqm,
                deed_hash: deed_hash.to_string(),
                locked: false,
            },
        );
        Ok(())
    }

    pub fn transfer_title(
        &mut self,
        parcel_id: &str,
        current_owner: &str,
        new_owner: &str,
        deed_hash: &str,
    ) -> Result<(), GovError> {
        let parcel = self
            .parcels
            .get_mut(parcel_id)
            .ok_or_else(|| GovError::NotFound(parcel_id.into()))?;
        if parcel.locked {
            return Err(GovError::InvalidInput("parcel is locked by lien or mutation lock".into()));
        }
        if parcel.owner != current_owner {
            return Err(GovError::Unauthorized("caller is not current owner".into()));
        }
        parcel.owner = new_owner.to_string();
        parcel.deed_hash = deed_hash.to_string();
        Ok(())
    }

    pub fn owner_of(&self, parcel_id: &str) -> Option<&str> {
        self.parcels.get(parcel_id).map(|p| p.owner.as_str())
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
    fn transfers_registered_land_title() {
        let mut reg = LandCadastreRegistry::default();
        reg.register_parcel("T-1", "alice", 250, "0xh1").unwrap();
        reg.transfer_title("T-1", "alice", "bob", "0xh2").unwrap();
        assert_eq!(reg.owner_of("T-1"), Some("bob"));
    }
}
