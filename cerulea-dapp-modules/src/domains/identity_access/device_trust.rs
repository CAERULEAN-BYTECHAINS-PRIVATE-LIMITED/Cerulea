use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "device-trust",
    title: "Device & Session Trust",
    raw_category: "identity-access",
    domain: DappDomain::IdentityAccess,
    division: None,
    blurb: "Bind sessions to trusted devices; manage active sessions.",
    depends_on: &["wallet-auth"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by device-trust.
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
pub struct TrustedDevice {
    pub device_id: String,
    pub account_id: String,
    pub label: String,
    pub trusted: bool,
    pub last_seen_at: u64,
}

#[derive(Debug, Default)]
pub struct DeviceTrustState {
    devices: BTreeMap<(String, String), TrustedDevice>,
}

impl DeviceTrustState {
    pub fn bind_device(
        &mut self,
        account_id: &str,
        device_id: &str,
        label: &str,
        now: u64,
    ) -> Result<(), ModuleError> {
        require_non_empty(account_id, "account_id")?;
        require_non_empty(device_id, "device_id")?;
        require_non_empty(label, "label")?;
        self.devices.insert(
            (account_id.to_string(), device_id.to_string()),
            TrustedDevice {
                device_id: device_id.to_string(),
                account_id: account_id.to_string(),
                label: label.to_string(),
                trusted: true,
                last_seen_at: now,
            },
        );
        Ok(())
    }

    pub fn revoke_device(&mut self, account_id: &str, device_id: &str) -> Result<(), ModuleError> {
        let dev = self
            .devices
            .get_mut(&(account_id.to_string(), device_id.to_string()))
            .ok_or_else(|| ModuleError::NotFound("Device not found".into()))?;
        dev.trusted = false;
        Ok(())
    }

    pub fn verify_session(&mut self, account_id: &str, device_id: &str, now: u64) -> Result<(), ModuleError> {
        let dev = self
            .devices
            .get_mut(&(account_id.to_string(), device_id.to_string()))
            .ok_or_else(|| ModuleError::Unauthorized("Unknown device".into()))?;
        if !dev.trusted {
            return Err(ModuleError::Unauthorized("Device trust revoked".into()));
        }
        dev.last_seen_at = now;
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
        assert_eq!(frag.domain, DappDomain::IdentityAccess);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn binds_verifies_and_revokes_devices() {
        let mut state = DeviceTrustState::default();
        state.bind_device("alice", "dev_1", "Laptop", 10).unwrap();
        assert!(state.verify_session("alice", "dev_1", 20).is_ok());
        assert!(state.verify_session("alice", "dev_unknown", 20).is_err());
        state.revoke_device("alice", "dev_1").unwrap();
        assert!(state.verify_session("alice", "dev_1", 30).is_err());
    }
}
