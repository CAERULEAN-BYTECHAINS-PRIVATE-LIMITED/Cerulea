use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "secrets-manager-adapter",
    title: "Secrets Manager Adapter",
    raw_category: "security-compliance",
    domain: "security_compliance",
    division: None,
    blurb: "Fetch production secrets from a managed store.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];
pub const ACTIONS: &[&str] = &["create_request", "approve", "request"];

pub const SIGNING_REQUEST_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "req_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "digest", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "signed", field_type: "boolean", storage: FieldStorage::Database, required: true, unique: false, private: false },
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
pub struct SigningRequest {
    pub req_id: String,
    pub digest: String,
    pub approvals: BTreeSet<String>,
    pub signed: bool,
}

/// Threshold signing/custody engine requiring k-of-n authorized signers.
pub struct SecretsManagerAdapter {
    threshold: usize,
    signers: BTreeSet<String>,
    requests: BTreeMap<String, SigningRequest>,
}

impl SecretsManagerAdapter {
    pub fn new(threshold: usize, signers: &[&str]) -> Result<Self, EnterpriseError> {
        if signers.is_empty() || threshold == 0 || threshold > signers.len() {
            return Err(EnterpriseError::InvalidInput("invalid threshold".into()));
        }
        Ok(Self { threshold, signers: signers.iter().map(|s| (*s).to_string()).collect(), requests: BTreeMap::new() })
    }

    pub fn create_request(&mut self, caller: &str, req_id: &str, digest: &str) -> Result<(), EnterpriseError> {
        if !self.signers.contains(caller) {
            return Err(EnterpriseError::Unauthorized("caller is not a signer".into()));
        }
        if req_id.trim().is_empty() || digest.trim().is_empty() || self.requests.contains_key(req_id) {
            return Err(EnterpriseError::InvalidInput("invalid or duplicate request".into()));
        }
        let mut approvals = BTreeSet::new();
        approvals.insert(caller.to_string());
        let signed = approvals.len() >= self.threshold;
        self.requests.insert(req_id.to_string(), SigningRequest {
            req_id: req_id.to_string(),
            digest: digest.to_string(),
            approvals,
            signed,
        });
        Ok(())
    }

    pub fn approve(&mut self, caller: &str, req_id: &str) -> Result<bool, EnterpriseError> {
        if !self.signers.contains(caller) {
            return Err(EnterpriseError::Unauthorized("caller is not a signer".into()));
        }
        let req = self.requests.get_mut(req_id).ok_or_else(|| EnterpriseError::NotFound(req_id.into()))?;
        req.approvals.insert(caller.to_string());
        if req.approvals.len() >= self.threshold {
            req.signed = true;
        }
        Ok(req.signed)
    }

    pub fn request(&self, req_id: &str) -> Option<&SigningRequest> { self.requests.get(req_id) }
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
    fn requires_threshold_approvals_to_sign() {
        let mut eng = SecretsManagerAdapter::new(2, &["s1", "s2", "s3"]).unwrap();
        eng.create_request("s1", "r1", "0xdig").unwrap();
        assert!(!eng.request("r1").unwrap().signed);
        assert!(eng.approve("s2", "r1").unwrap());
    }
}
