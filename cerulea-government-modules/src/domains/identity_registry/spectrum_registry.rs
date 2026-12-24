use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec};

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
pub struct SpectrumGrant { pub start_mhz: u32, pub end_mhz: u32, pub licensee: String, pub expires_at: u64 }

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
        if overlaps { return Err(GovError::AlreadyExists("Frequency band overlaps existing allocation.".into())); }
        self.grants.push(SpectrumGrant { start_mhz, end_mhz, licensee: licensee.to_string(), expires_at });
        Ok(())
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
    fn prevents_overlapping_spectrum_allocations() {
        let mut reg = SpectrumRegistry::default();
        reg.allocate(700, 750, "telco_a", 1_000).unwrap();
        assert!(reg.allocate(740, 780, "telco_b", 1_000).is_err());
        reg.allocate(750, 800, "telco_b", 1_000).unwrap();
    }
}
