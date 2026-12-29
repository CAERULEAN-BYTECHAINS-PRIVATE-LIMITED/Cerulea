use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, GovError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "spectrum-registry",
    title: "Spectrum Registry",
    raw_category: "Identity & Registry",
    domain: "identity_registry",
    division: Some("govt"),
    blurb: "Allocations and leases for spectrum bands.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Spectrum Registry"];
pub const ACTIONS: &[&str] = &["allocate_band", "release_expired", "active_at", "lookup_frequency"];

pub const SPECTRUM_GRANT_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "start_mhz", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "end_mhz", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "licensee", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "expires_at", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "auction_ref", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: false },
    FieldSchema { name: "contact_email", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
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
pub struct SpectrumGrant {
    pub start_mhz: u32,
    pub end_mhz: u32,
    pub licensee: String,
    pub expires_at: u64,
}

/// Radio spectrum allocation registry preventing overlapping frequency band grants.
#[derive(Debug, Default)]
pub struct SpectrumRegistry {
    grants: Vec<SpectrumGrant>,
}

impl SpectrumRegistry {
    pub fn allocate(&mut self, start_mhz: u32, end_mhz: u32, licensee: &str, expires_at: u64) -> Result<(), GovError> {
        if end_mhz <= start_mhz || licensee.trim().is_empty() {
            return Err(GovError::InvalidInput("Invalid frequency band or licensee.".into()));
        }
        let overlaps = self.grants.iter().any(|g| start_mhz < g.end_mhz && end_mhz > g.start_mhz);
        if overlaps {
            return Err(GovError::AlreadyExists("Frequency band overlaps existing allocation.".into()));
        }
        self.grants.push(SpectrumGrant {
            start_mhz,
            end_mhz,
            licensee: licensee.to_string(),
            expires_at,
        });
        Ok(())
    }

    pub fn release_expired(&mut self, now: u64) -> usize {
        let before = self.grants.len();
        self.grants.retain(|g| g.expires_at > now);
        before - self.grants.len()
    }

    pub fn lookup_frequency(&self, mhz: u32, now: u64) -> Option<&SpectrumGrant> {
        self.grants
            .iter()
            .find(|g| mhz >= g.start_mhz && mhz < g.end_mhz && g.expires_at > now)
    }

    pub fn active_at(&self, now: u64) -> Vec<&SpectrumGrant> {
        self.grants.iter().filter(|g| g.expires_at > now).collect()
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
    fn prevents_overlapping_and_releases_expired_allocations() {
        let mut reg = SpectrumRegistry::default();
        reg.allocate(700, 750, "telco_a", 1_000).unwrap();
        assert!(reg.allocate(740, 780, "telco_b", 1_000).is_err());
        reg.allocate(750, 800, "telco_b", 2_000).unwrap();
        assert_eq!(reg.lookup_frequency(720, 500).unwrap().licensee, "telco_a");
        assert_eq!(reg.release_expired(1_500), 1);
        assert_eq!(reg.active_at(1_500).len(), 1);
    }

    #[test]
    fn routes_band_on_chain_and_contact_to_db() {
        let mut values = BTreeMap::new();
        values.insert("start_mhz".into(), "700".into());
        values.insert("contact_email".into(), "ops@telco.example".into());
        let (on_chain, db) = route_storage(SPECTRUM_GRANT_SCHEMA, &values);
        assert_eq!(on_chain.get("start_mhz").map(String::as_str), Some("700"));
        assert!(!on_chain.contains_key("contact_email"));
        assert_eq!(db.get("start_mhz").map(String::as_str), Some(ON_CHAIN_DB_MARKER));
        assert_eq!(db.get("contact_email").map(String::as_str), Some("ops@telco.example"));
    }
}
