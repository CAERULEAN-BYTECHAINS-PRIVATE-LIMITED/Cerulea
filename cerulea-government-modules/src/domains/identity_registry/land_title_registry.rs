use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec};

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

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

pub use crate::domains::government::gov_land_cadastre::{LandCadastreRegistry, Parcel};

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
