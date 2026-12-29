use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "itam-asset-inventory",
    title: "IT Asset Inventory",
    raw_category: "Enterprise",
    domain: "enterprise",
    division: Some("enterprise"),
    blurb: "Hardware/software inventory with lifecycle events.",
    depends_on: &["stf"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Itam Asset Inventory"];
pub const ACTIONS: &[&str] = &["register_asset", "assign_asset", "return_to_stock", "start_maintenance", "retire_asset", "active_inventory_value"];

pub const IT_ASSET_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::Database, required: true, unique: true, private: false },
    FieldSchema { name: "asset_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "serial_or_key", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "kind", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "custodian", field_type: "string", storage: FieldStorage::Database, required: false, unique: false, private: true },
    FieldSchema { name: "model_name", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "cost_cents", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: true },
    FieldSchema { name: "registered_at", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AssetKind {
    Hardware,
    SoftwareLicense,
    VirtualResource,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AssetStatus {
    InStock,
    Assigned,
    Maintenance,
    Retired,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AssetEvent {
    pub event_type: String,
    pub actor: String,
    pub details: String,
    pub timestamp: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ItAsset {
    pub asset_id: String,
    pub serial_or_key: String,
    pub kind: AssetKind,
    pub model_name: String,
    pub status: AssetStatus,
    pub custodian: Option<String>,
    pub cost_cents: u128,
    pub registered_at: u64,
    pub retired_at: Option<u64>,
    pub history: Vec<AssetEvent>,
}

/// IT asset inventory engine tracking hardware/software registration, custody assignment,
/// maintenance transitions, retirement, and immutable lifecycle audit trail.
pub struct ItamInventoryEngine {
    admin: String,
    assets: BTreeMap<String, ItAsset>,
    serial_index: BTreeMap<String, String>,
}

impl ItamInventoryEngine {
    pub fn new(admin: &str) -> Result<Self, EnterpriseError> {
        if admin.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("admin is required".into()));
        }
        Ok(Self {
            admin: admin.to_string(),
            assets: BTreeMap::new(),
            serial_index: BTreeMap::new(),
        })
    }

    pub fn register_asset(
        &mut self,
        caller: &str,
        asset_id: &str,
        serial_or_key: &str,
        kind: AssetKind,
        model_name: &str,
        cost_cents: u128,
        now: u64,
    ) -> Result<ItAsset, EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can register assets".into()));
        }
        if asset_id.trim().is_empty() || serial_or_key.trim().is_empty() || model_name.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("asset_id, serial_or_key, and model_name required".into()));
        }
        if self.assets.contains_key(asset_id) {
            return Err(EnterpriseError::AlreadyExists(asset_id.into()));
        }
        if self.serial_index.contains_key(serial_or_key) {
            return Err(EnterpriseError::AlreadyExists(format!("serial already registered: {serial_or_key}")));
        }
        let asset = ItAsset {
            asset_id: asset_id.to_string(),
            serial_or_key: serial_or_key.to_string(),
            kind,
            model_name: model_name.to_string(),
            status: AssetStatus::InStock,
            custodian: None,
            cost_cents,
            registered_at: now,
            retired_at: None,
            history: vec![AssetEvent {
                event_type: "registered".into(),
                actor: caller.to_string(),
                details: format!("registered {model_name} ({serial_or_key})"),
                timestamp: now,
            }],
        };
        self.serial_index
            .insert(serial_or_key.to_string(), asset_id.to_string());
        self.assets.insert(asset_id.to_string(), asset.clone());
        Ok(asset)
    }

    pub fn assign_asset(
        &mut self,
        caller: &str,
        asset_id: &str,
        custodian: &str,
        now: u64,
    ) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can assign assets".into()));
        }
        if custodian.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("custodian is required".into()));
        }
        let asset = self
            .assets
            .get_mut(asset_id)
            .ok_or_else(|| EnterpriseError::NotFound(asset_id.into()))?;
        if asset.status == AssetStatus::Retired {
            return Err(EnterpriseError::Restricted("cannot assign retired asset".into()));
        }
        if asset.status == AssetStatus::Maintenance {
            return Err(EnterpriseError::Restricted("cannot assign asset in maintenance".into()));
        }
        asset.custodian = Some(custodian.to_string());
        asset.status = AssetStatus::Assigned;
        asset.history.push(AssetEvent {
            event_type: "assigned".into(),
            actor: caller.to_string(),
            details: format!("assigned to {custodian}"),
            timestamp: now,
        });
        Ok(())
    }

    pub fn return_to_stock(&mut self, caller: &str, asset_id: &str, now: u64) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can return assets".into()));
        }
        let asset = self
            .assets
            .get_mut(asset_id)
            .ok_or_else(|| EnterpriseError::NotFound(asset_id.into()))?;
        if asset.status == AssetStatus::Retired {
            return Err(EnterpriseError::Restricted("retired asset cannot return to stock".into()));
        }
        asset.custodian = None;
        asset.status = AssetStatus::InStock;
        asset.history.push(AssetEvent {
            event_type: "returned".into(),
            actor: caller.to_string(),
            details: "returned to stock".into(),
            timestamp: now,
        });
        Ok(())
    }

    pub fn start_maintenance(
        &mut self,
        caller: &str,
        asset_id: &str,
        note: &str,
        now: u64,
    ) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can update maintenance".into()));
        }
        let asset = self
            .assets
            .get_mut(asset_id)
            .ok_or_else(|| EnterpriseError::NotFound(asset_id.into()))?;
        if asset.status == AssetStatus::Retired {
            return Err(EnterpriseError::Restricted("retired asset cannot enter maintenance".into()));
        }
        asset.status = AssetStatus::Maintenance;
        asset.history.push(AssetEvent {
            event_type: "maintenance_started".into(),
            actor: caller.to_string(),
            details: note.to_string(),
            timestamp: now,
        });
        Ok(())
    }

    pub fn retire_asset(
        &mut self,
        caller: &str,
        asset_id: &str,
        reason: &str,
        now: u64,
    ) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can retire assets".into()));
        }
        let asset = self
            .assets
            .get_mut(asset_id)
            .ok_or_else(|| EnterpriseError::NotFound(asset_id.into()))?;
        if asset.status == AssetStatus::Retired {
            return Err(EnterpriseError::AlreadyExists("asset already retired".into()));
        }
        asset.status = AssetStatus::Retired;
        asset.custodian = None;
        asset.retired_at = Some(now);
        asset.history.push(AssetEvent {
            event_type: "retired".into(),
            actor: caller.to_string(),
            details: reason.to_string(),
            timestamp: now,
        });
        Ok(())
    }

    pub fn asset(&self, asset_id: &str) -> Option<&ItAsset> {
        self.assets.get(asset_id)
    }

    pub fn active_inventory_value(&self) -> u128 {
        self.assets
            .values()
            .filter(|a| a.status != AssetStatus::Retired)
            .map(|a| a.cost_cents)
            .sum()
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
    fn tracks_full_asset_lifecycle_and_blocks_invalid_transitions() {
        let mut inv = ItamInventoryEngine::new("it_admin").unwrap();
        inv.register_asset(
            "it_admin",
            "ast_01",
            "SN-9001",
            AssetKind::Hardware,
            "ThinkPad X1",
            180_000,
            10,
        )
        .unwrap();

        // Duplicate serial blocked
        assert!(matches!(
            inv.register_asset(
                "it_admin",
                "ast_02",
                "SN-9001",
                AssetKind::Hardware,
                "Clone",
                100_000,
                11,
            ),
            Err(EnterpriseError::AlreadyExists(_))
        ));

        inv.assign_asset("it_admin", "ast_01", "emp_42", 20).unwrap();
        assert_eq!(inv.asset("ast_01").unwrap().status, AssetStatus::Assigned);
        assert_eq!(inv.active_inventory_value(), 180_000);

        inv.start_maintenance("it_admin", "ast_01", "battery swap", 30).unwrap();
        assert!(matches!(
            inv.assign_asset("it_admin", "ast_01", "emp_99", 31),
            Err(EnterpriseError::Restricted(_))
        ));

        inv.return_to_stock("it_admin", "ast_01", 40).unwrap();
        inv.retire_asset("it_admin", "ast_01", "end of life", 50).unwrap();
        assert_eq!(inv.active_inventory_value(), 0);
        assert_eq!(inv.asset("ast_01").unwrap().history.len(), 5);
        assert!(matches!(
            inv.assign_asset("it_admin", "ast_01", "emp_99", 60),
            Err(EnterpriseError::Restricted(_))
        ));
    }
}
