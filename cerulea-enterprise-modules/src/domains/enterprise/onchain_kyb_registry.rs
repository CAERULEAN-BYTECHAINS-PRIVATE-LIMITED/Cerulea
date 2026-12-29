use std::collections::{BTreeMap, BTreeSet};

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "kyb-registry",
    title: "On-chain KYB Registry",
    raw_category: "Enterprise",
    domain: "enterprise",
    division: Some("enterprise"),
    blurb: "Entity onboarding: CIN, GSTIN, director credentials, beneficial ownership, and revocation.",
    depends_on: &["kyc-utility-registry"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Onchain Kyb Registry"];
pub const ACTIONS: &[&str] = &["onboard_entity", "update_directors", "revoke", "verify_active"];

pub const KYB_ENTITY_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "entity_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "cin", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "gstin", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "active", field_type: "boolean", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "version", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "legal_name", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "directors_json", field_type: "text", storage: FieldStorage::Database, required: true, unique: false, private: true },
    FieldSchema { name: "ubo_bps_json", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: true },
    FieldSchema { name: "revoked_reason", field_type: "text", storage: FieldStorage::Database, required: false, unique: false, private: false },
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
pub struct KybEntityRecord {
    pub entity_id: String,
    pub legal_name: String,
    pub cin: String,
    pub gstin: String,
    pub directors: BTreeSet<String>,
    pub ubo_bps: BTreeMap<String, u16>,
    pub active: bool,
    pub revoked_reason: Option<String>,
    pub version: u32,
}

/// On-chain Know Your Business (KYB) registry validating CIN, GSTIN, director lists,
/// beneficial ownership (UBO bps <= 10000), updates, and revocation.
pub struct OnchainKybRegistry {
    registrar: String,
    entities: BTreeMap<String, KybEntityRecord>,
    cin_index: BTreeMap<String, String>,
}

impl OnchainKybRegistry {
    pub fn new(registrar: &str) -> Result<Self, EnterpriseError> {
        if registrar.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("registrar is required".into()));
        }
        Ok(Self {
            registrar: registrar.to_string(),
            entities: BTreeMap::new(),
            cin_index: BTreeMap::new(),
        })
    }

    pub fn onboard_entity(
        &mut self,
        caller: &str,
        entity_id: &str,
        legal_name: &str,
        cin: &str,
        gstin: &str,
        directors: &[&str],
        ubo_bps: Vec<(&str, u16)>,
    ) -> Result<(), EnterpriseError> {
        if caller != self.registrar {
            return Err(EnterpriseError::Unauthorized("only registrar can onboard entities".into()));
        }
        if entity_id.trim().is_empty() || legal_name.trim().is_empty() || cin.trim().is_empty() || gstin.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("entity_id, legal_name, cin, and gstin required".into()));
        }
        if self.entities.contains_key(entity_id) {
            return Err(EnterpriseError::AlreadyExists(entity_id.into()));
        }
        let norm_cin = cin.to_ascii_uppercase();
        if self.cin_index.contains_key(&norm_cin) {
            return Err(EnterpriseError::AlreadyExists(format!("CIN already registered: {norm_cin}")));
        }
        if directors.is_empty() {
            return Err(EnterpriseError::InvalidInput("at least one director required".into()));
        }
        let ubo_total: u32 = ubo_bps.iter().map(|(_, b)| *b as u32).sum();
        if ubo_total > 10_000 {
            return Err(EnterpriseError::InvalidInput("UBO ownership bps cannot exceed 10000".into()));
        }
        self.cin_index.insert(norm_cin.clone(), entity_id.to_string());
        self.entities.insert(
            entity_id.to_string(),
            KybEntityRecord {
                entity_id: entity_id.to_string(),
                legal_name: legal_name.to_string(),
                cin: norm_cin,
                gstin: gstin.to_ascii_uppercase(),
                directors: directors.iter().map(|d| (*d).to_string()).collect(),
                ubo_bps: ubo_bps.into_iter().map(|(k, v)| (k.to_string(), v)).collect(),
                active: true,
                revoked_reason: None,
                version: 1,
            },
        );
        Ok(())
    }

    pub fn update_directors(
        &mut self,
        caller: &str,
        entity_id: &str,
        directors: &[&str],
    ) -> Result<u32, EnterpriseError> {
        if caller != self.registrar {
            return Err(EnterpriseError::Unauthorized("only registrar can update directors".into()));
        }
        if directors.is_empty() {
            return Err(EnterpriseError::InvalidInput("at least one director required".into()));
        }
        let rec = self
            .entities
            .get_mut(entity_id)
            .ok_or_else(|| EnterpriseError::NotFound(entity_id.into()))?;
        if !rec.active {
            return Err(EnterpriseError::Restricted("cannot update revoked entity".into()));
        }
        rec.directors = directors.iter().map(|d| (*d).to_string()).collect();
        rec.version += 1;
        Ok(rec.version)
    }

    pub fn revoke(&mut self, caller: &str, entity_id: &str, reason: &str) -> Result<(), EnterpriseError> {
        if caller != self.registrar {
            return Err(EnterpriseError::Unauthorized("only registrar can revoke entities".into()));
        }
        let rec = self
            .entities
            .get_mut(entity_id)
            .ok_or_else(|| EnterpriseError::NotFound(entity_id.into()))?;
        rec.active = false;
        rec.revoked_reason = Some(reason.to_string());
        Ok(())
    }

    pub fn verify_active(&self, entity_id: &str) -> Result<&KybEntityRecord, EnterpriseError> {
        let rec = self
            .entities
            .get(entity_id)
            .ok_or_else(|| EnterpriseError::NotFound(entity_id.into()))?;
        if !rec.active {
            return Err(EnterpriseError::Restricted("entity KYB is revoked".into()));
        }
        Ok(rec)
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
    fn onboards_updates_and_revokes_business_entity() {
        let mut reg = OnchainKybRegistry::new("reg").unwrap();
        reg.onboard_entity(
            "reg",
            "ent_1",
            "Cerulea Labs Pvt Ltd",
            "U72900TG2026PTC000001",
            "36AABCC1234D1Z5",
            &["dir_a"],
            vec![("founder_1", 6_000), ("founder_2", 4_000)],
        )
        .unwrap();

        assert!(matches!(
            reg.onboard_entity("reg", "ent_2", "Dup", "U72900TG2026PTC000001", "36AABCC1234D1Z9", &["d"], vec![]),
            Err(EnterpriseError::AlreadyExists(_))
        ));

        assert_eq!(reg.update_directors("reg", "ent_1", &["dir_a", "dir_b"]).unwrap(), 2);
        assert!(reg.verify_active("ent_1").is_ok());
        reg.revoke("reg", "ent_1", "strike-off").unwrap();
        assert!(matches!(
            reg.verify_active("ent_1"),
            Err(EnterpriseError::Restricted(_))
        ));
    }
}
