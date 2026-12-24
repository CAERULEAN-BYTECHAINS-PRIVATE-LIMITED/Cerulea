use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "dao-multisig-safe",
    title: "DAO Multisig (Safe-compatible)",
    raw_category: "DAOs & Governance",
    domain: DappDomain::GovernanceTreasury,
    division: None,
    blurb: "Treasury control with threshold approvals.",
    depends_on: &["treasury"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by dao-multisig-safe.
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
use crate::validator::require_non_empty;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MultisigTx {
    pub tx_id: String,
    pub payload_hash: String,
    pub approvals: BTreeSet<String>,
    pub executed: bool,
}

/// Safe-compatible M-of-N DAO multisig enforcing owner approvals and single execution.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DaoMultisig {
    owners: BTreeSet<String>,
    threshold: usize,
    txs: BTreeMap<String, MultisigTx>,
}

impl DaoMultisig {
    pub fn new(owners: &[&str], threshold: usize) -> Result<Self, ModuleError> {
        let owner_set: BTreeSet<String> = owners.iter().map(|o| (*o).to_string()).collect();
        if owner_set.is_empty() || threshold == 0 || threshold > owner_set.len() {
            return Err(ModuleError::InvalidInput("Invalid multisig owners or threshold.".into()));
        }
        Ok(Self { owners: owner_set, threshold, txs: BTreeMap::new() })
    }

    pub fn propose(&mut self, caller: &str, tx_id: &str, payload_hash: &str) -> Result<(), ModuleError> {
        if !self.owners.contains(caller) { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        require_non_empty(tx_id, "tx_id")?;
        require_non_empty(payload_hash, "payload_hash")?;
        if self.txs.contains_key(tx_id) { return Err(ModuleError::AlreadyExists("Transaction exists.".into())); }
        let mut approvals = BTreeSet::new();
        approvals.insert(caller.to_string());
        self.txs.insert(tx_id.to_string(), MultisigTx { tx_id: tx_id.to_string(), payload_hash: payload_hash.to_string(), approvals, executed: false });
        Ok(())
    }

    pub fn approve(&mut self, caller: &str, tx_id: &str) -> Result<usize, ModuleError> {
        if !self.owners.contains(caller) { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        let tx = self.txs.get_mut(tx_id).ok_or_else(|| ModuleError::NotFound("Tx not found.".into()))?;
        if tx.executed { return Err(ModuleError::AlreadyExists("Tx already executed.".into())); }
        tx.approvals.insert(caller.to_string());
        Ok(tx.approvals.len())
    }

    pub fn execute(&mut self, tx_id: &str) -> Result<(), ModuleError> {
        let tx = self.txs.get_mut(tx_id).ok_or_else(|| ModuleError::NotFound("Tx not found.".into()))?;
        if tx.executed { return Err(ModuleError::AlreadyExists("Tx already executed.".into())); }
        if tx.approvals.len() < self.threshold {
            return Err(ModuleError::Unauthorized("Approval threshold not met.".into()));
        }
        tx.executed = true;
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
        assert_eq!(frag.domain, DappDomain::GovernanceTreasury);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn enforces_m_of_n_multisig_threshold_and_single_exec() {
        let mut ms = DaoMultisig::new(&["a", "b", "c"], 2).unwrap();
        ms.propose("a", "tx1", "0xhash").unwrap();
        assert!(ms.execute("tx1").is_err());
        assert!(ms.approve("eve", "tx1").is_err());
        ms.approve("b", "tx1").unwrap();
        ms.execute("tx1").unwrap();
        assert!(ms.execute("tx1").is_err());
    }
}
