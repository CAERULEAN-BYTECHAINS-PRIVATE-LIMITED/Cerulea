use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "gov-land-cadastre",
    title: "Land Cadastre & Mutation Lock",
    raw_category: "Government",
    domain: "government",
    division: None,
    blurb: "Land Cadastre & Mutation Lock for sovereign Government deployments.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

use crate::types::GovError;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Parcel { pub parcel_id: String, pub owner: String, pub area_sqm: u64, pub deed_hash: String }

/// Sovereign land cadastre tracking parcel ownership and deed history.
#[derive(Debug, Default)]
pub struct LandCadastreRegistry {
    parcels: BTreeMap<String, Parcel>,
}

impl LandCadastreRegistry {
    pub fn register_parcel(&mut self, parcel_id: &str, owner: &str, area_sqm: u64, deed_hash: &str) -> Result<(), GovError> {
        if area_sqm == 0 || deed_hash.trim().is_empty() { return Err(GovError::InvalidInput("Invalid parcel data.".into())); }
        if self.parcels.contains_key(parcel_id) { return Err(GovError::AlreadyExists("Parcel already registered.".into())); }
        self.parcels.insert(parcel_id.to_string(), Parcel { parcel_id: parcel_id.to_string(), owner: owner.to_string(), area_sqm, deed_hash: deed_hash.to_string() });
        Ok(())
    }

    pub fn transfer_title(&mut self, parcel_id: &str, from: &str, to: &str, new_deed_hash: &str) -> Result<(), GovError> {
        let p = self.parcels.get_mut(parcel_id).ok_or_else(|| GovError::NotFound("Parcel not found.".into()))?;
        if p.owner != from { return Err(GovError::Unauthorized("Sender is not registered owner.".into())); }
        p.owner = to.to_string();
        p.deed_hash = new_deed_hash.to_string();
        Ok(())
    }

    pub fn owner_of(&self, parcel_id: &str) -> Option<&str> { self.parcels.get(parcel_id).map(|p| p.owner.as_str()) }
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
    fn registers_and_transfers_land_parcels() {
        let mut cad = LandCadastreRegistry::default();
        cad.register_parcel("P-101", "alice", 500, "0xd1").unwrap();
        assert!(cad.transfer_title("P-101", "bob", "carol", "0xd2").is_err());
        cad.transfer_title("P-101", "alice", "bob", "0xd2").unwrap();
        assert_eq!(cad.owner_of("P-101"), Some("bob"));
    }
}
