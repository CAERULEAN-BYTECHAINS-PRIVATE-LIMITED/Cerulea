use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "gov-grant-utilisation",
    title: "Grant Allocation & Utilisation",
    raw_category: "Government",
    domain: "government",
    division: None,
    blurb: "Grant Allocation & Utilisation for sovereign Government deployments.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

use crate::types::GovError;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GrantAllocation { pub grant_id: String, pub allocated: u128, pub utilized: u128 }

/// Public grant utilisation tracker preventing overspend and recording proof hashes.
#[derive(Debug, Default)]
pub struct GrantUtilisationLedger {
    grants: BTreeMap<String, GrantAllocation>,
    receipts: BTreeMap<String, Vec<String>>,
}

impl GrantUtilisationLedger {
    pub fn allocate(&mut self, grant_id: &str, amount: u128) -> Result<(), GovError> {
        if grant_id.trim().is_empty() || amount == 0 { return Err(GovError::InvalidInput("Invalid grant allocation.".into())); }
        self.grants.insert(grant_id.to_string(), GrantAllocation { grant_id: grant_id.to_string(), allocated: amount, utilized: 0 });
        Ok(())
    }

    pub fn spend(&mut self, grant_id: &str, amount: u128, receipt_hash: &str) -> Result<u128, GovError> {
        if amount == 0 || receipt_hash.trim().is_empty() { return Err(GovError::InvalidInput("Invalid spend.".into())); }
        let g = self.grants.get_mut(grant_id).ok_or_else(|| GovError::NotFound("Grant not found.".into()))?;
        let remaining = g.allocated.saturating_sub(g.utilized);
        if amount > remaining { return Err(GovError::InsufficientBudget { available: remaining, required: amount }); }
        g.utilized += amount;
        self.receipts.entry(grant_id.to_string()).or_default().push(receipt_hash.to_string());
        Ok(g.allocated - g.utilized)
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
    fn tracks_grant_utilisation_and_blocks_overspend() {
        let mut ledger = GrantUtilisationLedger::default();
        ledger.allocate("g1", 1_000).unwrap();
        assert_eq!(ledger.spend("g1", 400, "0xr1").unwrap(), 600);
        assert!(ledger.spend("g1", 700, "0xr2").is_err());
    }
}
