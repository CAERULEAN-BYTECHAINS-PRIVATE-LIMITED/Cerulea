use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "cbdc-distribution",
    title: "CBDC Distribution Engine",
    raw_category: "Government",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "Two-tier CBDC architecture with central bank issuance, commercial bank distribution, and programmable money policy enforcement.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["CbdcBalance", "PolicyRule"];

pub const ACTIONS: &[&str] = &[
    "issue_to_bank",
    "distribute_to_retail",
    "transfer_retail",
    "redeem",
    "balance_of",
    "anchor_record",
];

/// Represents one verifiable record anchored by cbdc-distribution-engine.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for cbdc-distribution-engine.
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

/// Builds the Blueprint fragment contributed by cbdc-distribution-engine.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

/// Stateful two-tier CBDC engine enforcing central bank issuance and retail wallet caps.
#[derive(Debug, Default)]
pub struct CbdcDistributionEngine {
    central_bank_id: String,
    max_retail_wallet: u128,
    wholesale_balances: BTreeMap<String, u128>,
    retail_balances: BTreeMap<String, u128>,
    total_supply: u128,
}

impl CbdcDistributionEngine {
    pub fn new(central_bank_id: &str, max_retail_wallet: u128) -> Self {
        Self {
            central_bank_id: central_bank_id.to_string(),
            max_retail_wallet,
            wholesale_balances: BTreeMap::new(),
            retail_balances: BTreeMap::new(),
            total_supply: 0,
        }
    }

    pub fn issue_to_bank(&mut self, caller: &str, bank_id: &str, amount: u128) -> Result<(), ModuleError> {
        if caller != self.central_bank_id {
            return Err(ModuleError::Unauthorized("Only the central bank can issue CBDC.".into()));
        }
        require_non_empty(bank_id, "bank_id")?;
        require_positive_u128(amount, "amount")?;
        *self.wholesale_balances.entry(bank_id.to_string()).or_insert(0) += amount;
        self.total_supply = self.total_supply.saturating_add(amount);
        Ok(())
    }

    pub fn distribute_to_retail(
        &mut self,
        bank_id: &str,
        citizen_id: &str,
        amount: u128,
    ) -> Result<(), ModuleError> {
        require_non_empty(citizen_id, "citizen_id")?;
        require_positive_u128(amount, "amount")?;
        let bank_bal = self.wholesale_balances.get(bank_id).copied().unwrap_or(0);
        if bank_bal < amount {
            return Err(ModuleError::InsufficientBalance { available: bank_bal, required: amount });
        }
        let next_retail = self.retail_balances.get(citizen_id).copied().unwrap_or(0).saturating_add(amount);
        if self.max_retail_wallet > 0 && next_retail > self.max_retail_wallet {
            return Err(ModuleError::InvalidInput("Exceeds maximum retail wallet balance.".into()));
        }
        self.wholesale_balances.insert(bank_id.to_string(), bank_bal - amount);
        self.retail_balances.insert(citizen_id.to_string(), next_retail);
        Ok(())
    }

    pub fn transfer_retail(&mut self, from: &str, to: &str, amount: u128) -> Result<(), ModuleError> {
        require_non_empty(to, "to")?;
        require_positive_u128(amount, "amount")?;
        let from_bal = self.retail_balances.get(from).copied().unwrap_or(0);
        if from_bal < amount {
            return Err(ModuleError::InsufficientBalance { available: from_bal, required: amount });
        }
        let to_next = self.retail_balances.get(to).copied().unwrap_or(0).saturating_add(amount);
        if self.max_retail_wallet > 0 && to_next > self.max_retail_wallet {
            return Err(ModuleError::InvalidInput("Recipient exceeds maximum retail wallet balance.".into()));
        }
        self.retail_balances.insert(from.to_string(), from_bal - amount);
        self.retail_balances.insert(to.to_string(), to_next);
        Ok(())
    }

    pub fn redeem(&mut self, bank_id: &str, amount: u128) -> Result<(), ModuleError> {
        require_positive_u128(amount, "amount")?;
        let bank_bal = self.wholesale_balances.get(bank_id).copied().unwrap_or(0);
        if bank_bal < amount {
            return Err(ModuleError::InsufficientBalance { available: bank_bal, required: amount });
        }
        self.wholesale_balances.insert(bank_id.to_string(), bank_bal - amount);
        self.total_supply = self.total_supply.saturating_sub(amount);
        Ok(())
    }

    pub fn retail_balance_of(&self, citizen_id: &str) -> u128 {
        self.retail_balances.get(citizen_id).copied().unwrap_or(0)
    }

    pub fn total_supply(&self) -> u128 {
        self.total_supply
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
    fn engine_enforces_two_tier_issuance_and_wallet_cap() {
        let mut engine = CbdcDistributionEngine::new("rbi", 50_000);
        assert!(engine.issue_to_bank("bank-1", "bank-1", 100_000).is_err());
        engine.issue_to_bank("rbi", "bank-1", 100_000).unwrap();
        assert!(engine.distribute_to_retail("bank-1", "alice", 60_000).is_err());
        engine.distribute_to_retail("bank-1", "alice", 30_000).unwrap();
        engine.transfer_retail("alice", "bob", 10_000).unwrap();
        assert_eq!(engine.retail_balance_of("alice"), 20_000);
        assert_eq!(engine.retail_balance_of("bob"), 10_000);
        engine.redeem("bank-1", 20_000).unwrap();
        assert_eq!(engine.total_supply(), 80_000);
    }
}
