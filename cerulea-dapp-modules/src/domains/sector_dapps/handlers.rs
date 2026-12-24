use std::collections::BTreeMap;

use crate::types::ModuleError;
use crate::validator::require_non_empty;

/// Tracks granular revocable patient consent grants by (patient, provider).
#[derive(Debug, Default)]
pub struct ConsentLedger {
    grants: BTreeMap<(String, String), bool>,
}

impl ConsentLedger {
    pub fn set_consent(&mut self, patient: &str, provider: &str, granted: bool) -> Result<(), ModuleError> {
        require_non_empty(patient, "patient")?;
        require_non_empty(provider, "provider")?;
        self.grants
            .insert((patient.to_string(), provider.to_string()), granted);
        Ok(())
    }

    pub fn is_granted(&self, patient: &str, provider: &str) -> bool {
        self.grants
            .get(&(patient.to_string(), provider.to_string()))
            .copied()
            .unwrap_or(false)
    }
}
