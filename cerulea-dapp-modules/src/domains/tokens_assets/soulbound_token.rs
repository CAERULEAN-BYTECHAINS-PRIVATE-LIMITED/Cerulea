use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "soulbound-token",
    title: "Soulbound Token",
    raw_category: "tokens-assets",
    domain: DappDomain::TokensAssets,
    division: None,
    blurb: "Non transferable tokens linked to identities.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SoulboundRecord {
    pub token_id: String,
    pub holder: String,
    pub issuer: String,
    pub schema: String,
    pub metadata_hash: String,
    pub issued_at: u64,
    pub expires_at: Option<u64>,
    pub revoked: bool,
    pub revoke_reason: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SoulboundEvent {
    Issued { token_id: String, holder: String, issuer: String },
    Revoked { token_id: String, by: String, reason: String },
    Burned { token_id: String, holder: String },
    IssuerUpdated { by: String, issuer: String, enabled: bool },
}

/// Production-grade non-transferable Soulbound Token (SBT) registry with issuer
/// RBAC, schema tagging, expiry checks, revocation reasons, holder-initiated burn,
/// and typed event log.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SoulboundRegistry {
    owner: String,
    issuers: BTreeSet<String>,
    tokens: BTreeMap<String, SoulboundRecord>,
    by_holder: BTreeMap<String, BTreeSet<String>>,
    events: Vec<SoulboundEvent>,
}

impl SoulboundRegistry {
    pub fn new(owner: &str) -> Result<Self, ModuleError> {
        require_non_empty(owner, "owner")?;
        let mut issuers = BTreeSet::new();
        issuers.insert(owner.to_string());
        Ok(Self {
            owner: owner.to_string(),
            issuers,
            tokens: BTreeMap::new(),
            by_holder: BTreeMap::new(),
            events: Vec::new(),
        })
    }

    pub fn grant_issuer(&mut self, caller: &str, issuer: &str) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        require_non_empty(issuer, "issuer")?;
        self.issuers.insert(issuer.to_string());
        self.events.push(SoulboundEvent::IssuerUpdated { by: caller.to_string(), issuer: issuer.to_string(), enabled: true });
        Ok(())
    }

    pub fn revoke_issuer(&mut self, caller: &str, issuer: &str) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        self.issuers.remove(issuer);
        self.events.push(SoulboundEvent::IssuerUpdated { by: caller.to_string(), issuer: issuer.to_string(), enabled: false });
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    pub fn issue(
        &mut self,
        caller: &str,
        token_id: &str,
        holder: &str,
        schema: &str,
        metadata_hash: &str,
        issued_at: u64,
        expires_at: Option<u64>,
    ) -> Result<(), ModuleError> {
        if !self.issuers.contains(caller) {
            return Err(ModuleError::Unauthorized("Caller is not an authorized issuer.".into()));
        }
        require_non_empty(token_id, "token_id")?;
        require_non_empty(holder, "holder")?;
        require_non_empty(schema, "schema")?;
        require_non_empty(metadata_hash, "metadata_hash")?;
        if let Some(exp) = expires_at {
            if exp <= issued_at { return Err(ModuleError::InvalidInput("expires_at must exceed issued_at.".into())); }
        }
        if self.tokens.contains_key(token_id) {
            return Err(ModuleError::AlreadyExists(format!("SBT '{token_id}' already exists.")));
        }
        self.tokens.insert(token_id.to_string(), SoulboundRecord {
            token_id: token_id.to_string(),
            holder: holder.to_string(),
            issuer: caller.to_string(),
            schema: schema.to_string(),
            metadata_hash: metadata_hash.to_string(),
            issued_at,
            expires_at,
            revoked: false,
            revoke_reason: None,
        });
        self.by_holder.entry(holder.to_string()).or_default().insert(token_id.to_string());
        self.events.push(SoulboundEvent::Issued { token_id: token_id.to_string(), holder: holder.to_string(), issuer: caller.to_string() });
        Ok(())
    }

    pub fn transfer(&mut self, _token_id: &str, _to: &str) -> Result<(), ModuleError> {
        Err(ModuleError::Unauthorized("Soulbound tokens are non-transferable.".into()))
    }

    pub fn revoke(&mut self, caller: &str, token_id: &str, reason: &str) -> Result<(), ModuleError> {
        require_non_empty(reason, "reason")?;
        let rec = self.tokens.get_mut(token_id).ok_or_else(|| ModuleError::NotFound("SBT not found.".into()))?;
        if caller != self.owner && caller != rec.issuer {
            return Err(ModuleError::Unauthorized("Only issuer or owner can revoke SBT.".into()));
        }
        if rec.revoked { return Err(ModuleError::AlreadyExists("SBT already revoked.".into())); }
        rec.revoked = true;
        rec.revoke_reason = Some(reason.to_string());
        self.events.push(SoulboundEvent::Revoked { token_id: token_id.to_string(), by: caller.to_string(), reason: reason.to_string() });
        Ok(())
    }

    pub fn burn_by_holder(&mut self, caller: &str, token_id: &str) -> Result<(), ModuleError> {
        let holder = self.tokens.get(token_id).map(|r| r.holder.clone()).ok_or_else(|| ModuleError::NotFound("SBT not found.".into()))?;
        if caller != holder { return Err(ModuleError::Unauthorized("Only holder can burn their SBT.".into())); }
        self.tokens.remove(token_id);
        if let Some(set) = self.by_holder.get_mut(&holder) { set.remove(token_id); }
        self.events.push(SoulboundEvent::Burned { token_id: token_id.to_string(), holder });
        Ok(())
    }

    pub fn is_valid(&self, token_id: &str, now: u64) -> bool {
        self.tokens.get(token_id).map(|r| !r.revoked && r.expires_at.map(|e| now <= e).unwrap_or(true)).unwrap_or(false)
    }

    pub fn active_tokens_for(&self, holder: &str, now: u64) -> Vec<&SoulboundRecord> {
        self.by_holder.get(holder).map(|set| {
            set.iter()
                .filter_map(|id| self.tokens.get(id))
                .filter(|r| !r.revoked && r.expires_at.map(|e| now <= e).unwrap_or(true))
                .collect()
        }).unwrap_or_default()
    }

    pub fn events(&self) -> &[SoulboundEvent] { &self.events }
}

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![
            "issue".into(), "revoke".into(), "burn_by_holder".into(),
            "grant_issuer".into(), "revoke_issuer".into(),
        ],
        params,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.action_names.len(), 5);
    }

    #[test]
    fn enforces_non_transferable_issuer_rbac_expiry_and_holder_burn() {
        let mut reg = SoulboundRegistry::new("owner").unwrap();
        assert!(reg.issue("stranger", "s1", "alice", "kyc", "0xh", 10, None).is_err());
        reg.grant_issuer("owner", "gov").unwrap();
        reg.issue("gov", "s1", "alice", "kyc", "0xh1", 10, Some(100)).unwrap();
        assert!(reg.transfer("s1", "bob").is_err());
        assert!(reg.is_valid("s1", 50));
        assert!(!reg.is_valid("s1", 150));
        assert_eq!(reg.active_tokens_for("alice", 50).len(), 1);
        reg.revoke("gov", "s1", "expired kyc").unwrap();
        assert!(!reg.is_valid("s1", 50));

        reg.issue("gov", "s2", "alice", "degree", "0xh2", 10, None).unwrap();
        assert!(reg.burn_by_holder("bob", "s2").is_err());
        reg.burn_by_holder("alice", "s2").unwrap();
        assert!(!reg.is_valid("s2", 10));
    }
}
