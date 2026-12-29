use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "trade-finance-docs",
    title: "Trade Finance Documents",
    raw_category: "Trade & Commerce",
    domain: "trade_commerce",
    division: None,
    blurb: "LCs, eBL, invoices with tracked approvals and status.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Trade Finance Docs"];
pub const ACTIONS: &[&str] = &["issue", "revoke", "verify"];

pub const ATTESTATION_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "subject", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "digest", field_type: "hash", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "expires_at", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "revoked", field_type: "boolean", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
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
pub struct Attestation {
    pub id: String,
    pub subject: String,
    pub digest: String,
    pub expires_at: u64,
    pub revoked: bool,
}

/// Attestation registry supporting issuer issuance, expiry verification, and revocation.
pub struct TradeFinanceDocsEngine {
    issuer: String,
    items: BTreeMap<String, Attestation>,
}

impl TradeFinanceDocsEngine {
    pub fn new(issuer: &str) -> Result<Self, EnterpriseError> {
        if issuer.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("issuer is required".into()));
        }
        Ok(Self { issuer: issuer.to_string(), items: BTreeMap::new() })
    }

    pub fn issue(&mut self, caller: &str, id: &str, subject: &str, digest: &str, expires_at: u64, now: u64) -> Result<(), EnterpriseError> {
        if caller != self.issuer {
            return Err(EnterpriseError::Unauthorized("only issuer can issue attestations".into()));
        }
        if id.trim().is_empty() || subject.trim().is_empty() || digest.trim().is_empty() || expires_at <= now {
            return Err(EnterpriseError::InvalidInput("invalid attestation fields".into()));
        }
        if self.items.contains_key(id) {
            return Err(EnterpriseError::AlreadyExists(id.into()));
        }
        self.items.insert(id.to_string(), Attestation {
            id: id.to_string(),
            subject: subject.to_string(),
            digest: digest.to_string(),
            expires_at,
            revoked: false,
        });
        Ok(())
    }

    pub fn revoke(&mut self, caller: &str, id: &str) -> Result<(), EnterpriseError> {
        if caller != self.issuer {
            return Err(EnterpriseError::Unauthorized("only issuer can revoke".into()));
        }
        let att = self.items.get_mut(id).ok_or_else(|| EnterpriseError::NotFound(id.into()))?;
        att.revoked = true;
        Ok(())
    }

    pub fn verify(&self, id: &str, now: u64) -> Result<&Attestation, EnterpriseError> {
        let att = self.items.get(id).ok_or_else(|| EnterpriseError::NotFound(id.into()))?;
        if att.revoked {
            return Err(EnterpriseError::Restricted("attestation revoked".into()));
        }
        if now >= att.expires_at {
            return Err(EnterpriseError::Expired("attestation expired".into()));
        }
        Ok(att)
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
    fn issues_verifies_expires_and_revokes() {
        let mut reg = TradeFinanceDocsEngine::new("issuer").unwrap();
        reg.issue("issuer", "a1", "subj", "0xdig", 200, 100).unwrap();
        assert!(reg.verify("a1", 150).is_ok());
        assert!(matches!(reg.verify("a1", 200), Err(EnterpriseError::Expired(_))));
        reg.revoke("issuer", "a1").unwrap();
        assert!(matches!(reg.verify("a1", 150), Err(EnterpriseError::Restricted(_))));
    }
}
