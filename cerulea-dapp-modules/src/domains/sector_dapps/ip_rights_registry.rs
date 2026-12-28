use std::collections::BTreeMap;

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "ip-rights-registry",
    title: "IP Rights Registry",
    raw_category: "Media & IP",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Register patents, trademarks, copyrights, and trade secrets with ownership history, licensing terms, and royalty distribution rules.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["IpRegistration", "LicenseTerm"];

pub const ACTIONS: &[&str] = &[
    "register_ip",
    "transfer_ownership",
    "grant_license",
    "get_asset",
    "anchor_record",
];

/// Represents one verifiable record anchored by ip-rights-registry.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for ip-rights-registry.
pub fn anchor_record(
    record_id: &str,
    actor: &str,
    status: &str,
    content_hash: &str,
) -> Result<ModuleRecord, ModuleError> {
    require_non_empty(record_id, "record_id")?;
    require_non_empty(actor, "actor")?;
    require_non_empty(status, "status")?;
    require_non_empty(content_hash, "content_hash")?;
    Ok(ModuleRecord {
        record_id: record_id.to_string(),
        actor: actor.to_string(),
        status: status.to_string(),
        content_hash: content_hash.to_string(),
    })
}

/// Builds the Blueprint fragment contributed by ip-rights-registry.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LicenseGrant {
    pub licensee: String,
    pub jurisdiction: String,
    pub royalty_bps: u16,
    pub expires_at: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct IpAsset {
    pub id: String,
    pub ip_type: String,
    pub owner: String,
    pub filing_hash: String,
    pub ownership_history: Vec<String>,
    pub licenses: Vec<LicenseGrant>,
}

/// Stateful IP rights registry tracking patents/trademarks/copyrights, transfers, and licenses.
#[derive(Debug, Default)]
pub struct IpRightsRegistryEngine {
    assets: BTreeMap<String, IpAsset>,
}

impl IpRightsRegistryEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn register_ip(
        &mut self,
        id: &str,
        ip_type: &str,
        owner: &str,
        filing_doc: &[u8],
    ) -> Result<IpAsset, ModuleError> {
        require_non_empty(id, "id")?;
        require_non_empty(ip_type, "ip_type")?;
        require_non_empty(owner, "owner")?;
        if filing_doc.is_empty() {
            return Err(ModuleError::InvalidInput("IP filing document bytes are required.".into()));
        }
        if self.assets.contains_key(id) {
            return Err(ModuleError::AlreadyExists(format!("IP asset '{id}' already registered.")));
        }
        let asset = IpAsset {
            id: id.to_string(),
            ip_type: ip_type.to_string(),
            owner: owner.to_string(),
            filing_hash: sha256_hex(filing_doc),
            ownership_history: vec![owner.to_string()],
            licenses: Vec::new(),
        };
        self.assets.insert(id.to_string(), asset.clone());
        Ok(asset)
    }

    pub fn transfer_ownership(&mut self, id: &str, from: &str, to: &str) -> Result<(), ModuleError> {
        require_non_empty(to, "to")?;
        let asset = self
            .assets
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("IP asset '{id}' not found.")))?;
        if asset.owner != from {
            return Err(ModuleError::Unauthorized("Only the current owner can transfer IP.".into()));
        }
        asset.owner = to.to_string();
        asset.ownership_history.push(to.to_string());
        Ok(())
    }

    pub fn grant_license(
        &mut self,
        id: &str,
        caller: &str,
        license: LicenseGrant,
    ) -> Result<(), ModuleError> {
        if license.royalty_bps > 10_000 {
            return Err(ModuleError::InvalidInput("Royalty bps cannot exceed 10000.".into()));
        }
        let asset = self
            .assets
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("IP asset '{id}' not found.")))?;
        if asset.owner != caller {
            return Err(ModuleError::Unauthorized("Only the IP owner can grant licenses.".into()));
        }
        asset.licenses.push(license);
        Ok(())
    }

    pub fn get_asset(&self, id: &str) -> Option<&IpAsset> {
        self.assets.get(id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment_and_anchors_record() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::SectorDapps);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
        assert!(frag.action_names.len() >= 2);

        let rec = anchor_record("rec_1", "actor_1", "active", "0xabc123").unwrap();
        assert_eq!(rec.record_id, "rec_1");
        assert!(anchor_record("", "actor_1", "active", "0xabc123").is_err());
    }

    #[test]
    fn engine_registers_transfers_and_licenses_ip() {
        let mut engine = IpRightsRegistryEngine::new();
        engine.register_ip("pat-1", "patent", "inventor-a", b"claims-v1").unwrap();
        engine.grant_license("pat-1", "inventor-a", LicenseGrant { licensee: "corp-x".into(), jurisdiction: "IN".into(), royalty_bps: 500, expires_at: None }).unwrap();
        engine.transfer_ownership("pat-1", "inventor-a", "holding-co").unwrap();
        assert!(engine.grant_license("pat-1", "inventor-a", LicenseGrant { licensee: "bad".into(), jurisdiction: "US".into(), royalty_bps: 100, expires_at: None }).is_err());
        assert_eq!(engine.get_asset("pat-1").unwrap().ownership_history.len(), 2);
    }
}
