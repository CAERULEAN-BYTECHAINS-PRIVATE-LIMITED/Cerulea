use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "tokenomics",
    title: "Native governance-economics",
    raw_category: "economics-staking",
    domain: "economics_staking",
    division: None,
    blurb: "Define supply, issuance, and rewards.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["GovernanceParam"];
pub const ACTIONS: &[&str] = &["emit_epoch", "record_burn", "update_emission", "circulating_supply", "total_burned", "history", "ecosystem_share_bps"];

pub const EPOCH_EMISSION_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "epoch", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "total_minted", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "validator_rewards", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "treasury_rewards", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "ecosystem_rewards", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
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
pub struct EpochEmission {
    pub epoch: u64,
    pub total_minted: u128,
    pub validator_rewards: u128,
    pub treasury_rewards: u128,
    pub ecosystem_rewards: u128,
}

/// Manages native supply cap, epoch-based issuance schedules, split allocations
/// across validators/treasury/ecosystem, and burns.
pub struct GovernanceEconomicsEngine {
    admin: String,
    max_supply: u128,
    circulating_supply: u128,
    total_burned: u128,
    emission_per_epoch: u128,
    validator_share_bps: u16,
    treasury_share_bps: u16,
    ecosystem_share_bps: u16,
    last_epoch: u64,
    history: Vec<EpochEmission>,
}

impl GovernanceEconomicsEngine {
    pub fn new(
        admin: &str,
        initial_supply: u128,
        max_supply: u128,
        emission_per_epoch: u128,
        validator_share_bps: u16,
        treasury_share_bps: u16,
        ecosystem_share_bps: u16,
    ) -> Result<Self, EnterpriseError> {
        if admin.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("admin is required".into()));
        }
        if initial_supply > max_supply {
            return Err(EnterpriseError::InvalidInput("initial_supply exceeds max_supply".into()));
        }
        let sum_bps = validator_share_bps
            .saturating_add(treasury_share_bps)
            .saturating_add(ecosystem_share_bps);
        if sum_bps != 10_000 {
            return Err(EnterpriseError::InvalidInput("reward split bps must sum to 10000".into()));
        }
        Ok(Self {
            admin: admin.to_string(),
            max_supply,
            circulating_supply: initial_supply,
            total_burned: 0,
            emission_per_epoch,
            validator_share_bps,
            treasury_share_bps,
            ecosystem_share_bps,
            last_epoch: 0,
            history: Vec::new(),
        })
    }

    pub fn emit_epoch(&mut self, caller: &str, epoch: u64) -> Result<EpochEmission, EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can trigger epoch emission".into()));
        }
        if epoch <= self.last_epoch {
            return Err(EnterpriseError::AlreadyExists(format!("epoch {epoch} already emitted")));
        }
        let headroom = self.max_supply.saturating_sub(self.circulating_supply);
        let minted = self.emission_per_epoch.min(headroom);
        let validator_rewards = minted.saturating_mul(self.validator_share_bps as u128) / 10_000;
        let treasury_rewards = minted.saturating_mul(self.treasury_share_bps as u128) / 10_000;
        let ecosystem_rewards = minted
            .saturating_sub(validator_rewards)
            .saturating_sub(treasury_rewards);

        self.circulating_supply = self.circulating_supply.saturating_add(minted);
        self.last_epoch = epoch;

        let rec = EpochEmission {
            epoch,
            total_minted: minted,
            validator_rewards,
            treasury_rewards,
            ecosystem_rewards,
        };
        self.history.push(rec.clone());
        Ok(rec)
    }

    pub fn record_burn(&mut self, amount: u128) -> Result<(), EnterpriseError> {
        if amount == 0 {
            return Err(EnterpriseError::InvalidInput("burn amount must be positive".into()));
        }
        if amount > self.circulating_supply {
            return Err(EnterpriseError::InsufficientFunds {
                available: self.circulating_supply as i128,
                required: amount as i128,
            });
        }
        self.circulating_supply -= amount;
        self.total_burned = self.total_burned.saturating_add(amount);
        Ok(())
    }

    pub fn update_emission(&mut self, caller: &str, emission_per_epoch: u128) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can update emission".into()));
        }
        self.emission_per_epoch = emission_per_epoch;
        Ok(())
    }

    pub fn circulating_supply(&self) -> u128 {
        self.circulating_supply
    }

    pub fn total_burned(&self) -> u128 {
        self.total_burned
    }

    pub fn history(&self) -> &[EpochEmission] {
        &self.history
    }

    pub fn ecosystem_share_bps(&self) -> u16 {
        self.ecosystem_share_bps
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
    fn enforces_supply_cap_splits_and_burns() {
        let mut econ = GovernanceEconomicsEngine::new("gov", 900, 1_000, 80, 6_000, 2_500, 1_500).unwrap();
        let e1 = econ.emit_epoch("gov", 1).unwrap();
        assert_eq!(e1.total_minted, 80);
        assert_eq!(e1.validator_rewards, 48);
        assert_eq!(e1.treasury_rewards, 20);
        assert_eq!(e1.ecosystem_rewards, 12);

        // Epoch 2 capped by remaining headroom (20)
        let e2 = econ.emit_epoch("gov", 2).unwrap();
        assert_eq!(e2.total_minted, 20);
        assert_eq!(econ.circulating_supply(), 1_000);

        // Duplicate epoch rejected
        assert!(matches!(
            econ.emit_epoch("gov", 2),
            Err(EnterpriseError::AlreadyExists(_))
        ));

        econ.record_burn(50).unwrap();
        assert_eq!(econ.circulating_supply(), 950);
        assert_eq!(econ.total_burned(), 50);
    }
}
