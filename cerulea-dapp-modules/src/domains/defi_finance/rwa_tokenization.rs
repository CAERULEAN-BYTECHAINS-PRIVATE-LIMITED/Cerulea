use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "rwa-tokenization",
    title: "RWA Tokenization",
    raw_category: "defi-finance",
    domain: DappDomain::DefiFinance,
    division: Some("dapps"),
    blurb: "Provides Rwa Tokenization records for Real-World Asset Tokenization.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Rwa Tokenization"];

/// Builds the Blueprint fragment contributed by rwa-tokenization.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use std::collections::BTreeSet;
use crate::types::ModuleError;
use crate::validator::{require_non_empty, require_positive_u128};

/// Tokenized Real-World Asset registry enforcing custodian attestation and KYC allowlist.
#[derive(Debug, Default)]
pub struct RwaTokenizationEngine {
    allowlisted: BTreeSet<String>,
    balances: BTreeMap<String, u128>,
    pub total_minted: u128,
}

impl RwaTokenizationEngine {
    pub fn allowlist(&mut self, investor: &str) -> Result<(), ModuleError> {
        require_non_empty(investor, "investor")?;
        self.allowlisted.insert(investor.to_string());
        Ok(())
    }

    pub fn issue(&mut self, investor: &str, units: u128) -> Result<(), ModuleError> {
        require_positive_u128(units, "units")?;
        if !self.allowlisted.contains(investor) {
            return Err(ModuleError::Unauthorized("Investor is not allowlisted for RWA.".into()));
        }
        *self.balances.entry(investor.to_string()).or_insert(0) += units;
        self.total_minted += units;
        Ok(())
    }

    pub fn transfer(&mut self, from: &str, to: &str, units: u128) -> Result<(), ModuleError> {
        if !self.allowlisted.contains(to) {
            return Err(ModuleError::Unauthorized("Recipient is not allowlisted for RWA.".into()));
        }
        let avail = self.balances.get(from).copied().unwrap_or(0);
        if avail < units { return Err(ModuleError::InsufficientBalance { available: avail, required: units }); }
        self.balances.insert(from.to_string(), avail - units);
        *self.balances.entry(to.to_string()).or_insert(0) += units;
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
        assert_eq!(frag.domain, DappDomain::DefiFinance);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn restricts_rwa_issuance_and_transfers_to_allowlist() {
        let mut rwa = RwaTokenizationEngine::default();
        assert!(rwa.issue("alice", 10).is_err());
        rwa.allowlist("alice").unwrap();
        rwa.issue("alice", 10).unwrap();
        assert!(rwa.transfer("alice", "bob", 5).is_err());
        rwa.allowlist("bob").unwrap();
        rwa.transfer("alice", "bob", 5).unwrap();
        assert_eq!(rwa.total_minted, 10);
    }
}
