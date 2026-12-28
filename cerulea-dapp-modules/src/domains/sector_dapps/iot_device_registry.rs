use std::collections::BTreeMap;

use crate::crypto::sha256_hex;
use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "iot-device-registry",
    title: "IoT Device Registry",
    raw_category: "IoT",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Provisioning, identity, firmware versioning, and access credential lifecycle management for large IoT device fleets.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["DeviceRecord", "FirmwareVersion"];

pub const ACTIONS: &[&str] = &[
    "provision_device",
    "update_firmware",
    "rotate_credential",
    "decommission_device",
    "get_device",
    "anchor_record",
];

/// Represents one verifiable record anchored by iot-device-registry.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for iot-device-registry.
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

/// Builds the Blueprint fragment contributed by iot-device-registry.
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
pub struct DeviceRecord {
    pub device_id: String,
    pub owner_id: String,
    pub firmware_version: String,
    pub credential_hash: String,
    pub active: bool,
    pub rotated_at: u64,
}

/// Stateful IoT device fleet registry managing provisioning, firmware updates, and key rotation.
#[derive(Debug, Default)]
pub struct IotDeviceRegistryEngine {
    devices: BTreeMap<String, DeviceRecord>,
    max_fleet_size: usize,
}

impl IotDeviceRegistryEngine {
    pub fn new(max_fleet_size: usize) -> Self {
        Self {
            devices: BTreeMap::new(),
            max_fleet_size,
        }
    }

    pub fn provision_device(
        &mut self,
        device_id: &str,
        owner_id: &str,
        firmware_version: &str,
        credential_secret: &[u8],
        now: u64,
    ) -> Result<DeviceRecord, ModuleError> {
        require_non_empty(device_id, "device_id")?;
        require_non_empty(owner_id, "owner_id")?;
        require_non_empty(firmware_version, "firmware_version")?;
        if credential_secret.is_empty() {
            return Err(ModuleError::InvalidInput("Device credential bytes are required.".into()));
        }
        if self.max_fleet_size > 0 && self.devices.len() >= self.max_fleet_size {
            return Err(ModuleError::InvalidInput("Fleet size limit reached.".into()));
        }
        if self.devices.contains_key(device_id) {
            return Err(ModuleError::AlreadyExists(format!("Device '{device_id}' already provisioned.")));
        }
        let rec = DeviceRecord {
            device_id: device_id.to_string(),
            owner_id: owner_id.to_string(),
            firmware_version: firmware_version.to_string(),
            credential_hash: sha256_hex(credential_secret),
            active: true,
            rotated_at: now,
        };
        self.devices.insert(device_id.to_string(), rec.clone());
        Ok(rec)
    }

    pub fn update_firmware(&mut self, device_id: &str, firmware_version: &str) -> Result<(), ModuleError> {
        require_non_empty(firmware_version, "firmware_version")?;
        let d = self
            .devices
            .get_mut(device_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Device '{device_id}' not found.")))?;
        if !d.active {
            return Err(ModuleError::InvalidInput("Cannot update decommissioned device.".into()));
        }
        d.firmware_version = firmware_version.to_string();
        Ok(())
    }

    pub fn rotate_credential(
        &mut self,
        device_id: &str,
        new_secret: &[u8],
        now: u64,
    ) -> Result<String, ModuleError> {
        if new_secret.is_empty() {
            return Err(ModuleError::InvalidInput("New credential bytes are required.".into()));
        }
        let d = self
            .devices
            .get_mut(device_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Device '{device_id}' not found.")))?;
        let hash = sha256_hex(new_secret);
        d.credential_hash = hash.clone();
        d.rotated_at = now;
        Ok(hash)
    }

    pub fn decommission_device(&mut self, device_id: &str) -> Result<(), ModuleError> {
        let d = self
            .devices
            .get_mut(device_id)
            .ok_or_else(|| ModuleError::NotFound(format!("Device '{device_id}' not found.")))?;
        d.active = false;
        Ok(())
    }

    pub fn get_device(&self, device_id: &str) -> Option<&DeviceRecord> {
        self.devices.get(device_id)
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
    fn engine_provisions_updates_rotates_and_decommissions_devices() {
        let mut engine = IotDeviceRegistryEngine::new(2);
        engine.provision_device("dev-1", "ops", "1.0.0", b"key-1", 10).unwrap();
        engine.update_firmware("dev-1", "1.1.0").unwrap();
        let h2 = engine.rotate_credential("dev-1", b"key-2", 20).unwrap();
        assert_eq!(engine.get_device("dev-1").unwrap().credential_hash, h2);
        engine.decommission_device("dev-1").unwrap();
        assert!(engine.update_firmware("dev-1", "1.2.0").is_err());
    }
}
