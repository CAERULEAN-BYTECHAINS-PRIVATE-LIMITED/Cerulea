use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "vrf-randomness",
    title: "VRF Randomness",
    raw_category: "data-logic",
    domain: DappDomain::DataLogicStorage,
    division: Some("dapps"),
    blurb: "Provides Vrf Randomness records for Gaming Platform.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Vrf Randomness"];

/// Builds the Blueprint fragment contributed by vrf-randomness.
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
pub struct VrfRequest { pub request_id: String, pub seed: String, pub fulfilled: Option<u64> }

/// Request/fulfill VRF randomness coordinator enforcing single fulfillment per request.
#[derive(Debug, Default)]
pub struct VrfRandomnessEngine {
    requests: BTreeMap<String, VrfRequest>,
}

impl VrfRandomnessEngine {
    pub fn request(&mut self, request_id: &str, seed: &str) -> Result<(), ModuleError> {
        require_non_empty(request_id, "request_id")?;
        require_non_empty(seed, "seed")?;
        if self.requests.contains_key(request_id) {
            return Err(ModuleError::AlreadyExists("Request id already exists.".into()));
        }
        self.requests.insert(request_id.to_string(), VrfRequest { request_id: request_id.to_string(), seed: seed.to_string(), fulfilled: None });
        Ok(())
    }

    pub fn fulfill(&mut self, request_id: &str, proof_word: &str) -> Result<u64, ModuleError> {
        require_non_empty(proof_word, "proof_word")?;
        let req = self.requests.get_mut(request_id).ok_or_else(|| ModuleError::NotFound("VRF request not found.".into()))?;
        if req.fulfilled.is_some() {
            return Err(ModuleError::AlreadyExists("VRF request already fulfilled.".into()));
        }
        let mut h: u64 = 0xcbf29ce484222325;
        for b in req.seed.bytes().chain(proof_word.bytes()) {
            h ^= u64::from(b);
            h = h.wrapping_mul(0x100000001b3);
        }
        req.fulfilled = Some(h);
        Ok(h)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::DataLogicStorage);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn requests_and_fulfills_vrf_once_deterministically() {
        let mut vrf = VrfRandomnessEngine::default();
        vrf.request("r1", "block_42").unwrap();
        let val = vrf.fulfill("r1", "proof_a").unwrap();
        assert_ne!(val, 0);
        assert!(vrf.fulfill("r1", "proof_b").is_err());
    }
}
