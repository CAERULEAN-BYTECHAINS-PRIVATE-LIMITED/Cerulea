use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "commission-curves",
    title: "Validator Commission Curves",
    raw_category: "economics-staking",
    domain: "economics_staking",
    division: None,
    blurb: "Commission schedules for validator earnings.",
    depends_on: &["validators"],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];
pub const ACTIONS: &[&str] = &["register_validator", "update_base_rate", "effective_rate_bps", "split_reward"];

pub const VALIDATOR_COMMISSION_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "validator_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "base_rate_bps", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "max_rate_bps", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "max_change_bps", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "last_updated_at", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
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
pub struct CommissionTier {
    pub min_stake: u128,
    pub rate_bps: u16,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidatorCommission {
    pub validator_id: String,
    pub base_rate_bps: u16,
    pub max_rate_bps: u16,
    pub max_change_bps: u16,
    pub last_updated_at: u64,
    pub tiers: Vec<CommissionTier>,
}

/// Manages validator commission rates, step-change guardrails, cooldown windows,
/// tiered stake-based schedules, and reward splitting.
pub struct CommissionCurveEngine {
    min_update_cooldown: u64,
    global_max_bps: u16,
    schedules: BTreeMap<String, ValidatorCommission>,
}

impl CommissionCurveEngine {
    pub fn new(global_max_bps: u16, min_update_cooldown: u64) -> Result<Self, EnterpriseError> {
        if global_max_bps > 10_000 {
            return Err(EnterpriseError::InvalidInput("global_max_bps cannot exceed 10000".into()));
        }
        Ok(Self {
            min_update_cooldown,
            global_max_bps,
            schedules: BTreeMap::new(),
        })
    }

    pub fn register_validator(
        &mut self,
        validator_id: &str,
        base_rate_bps: u16,
        max_rate_bps: u16,
        max_change_bps: u16,
        tiers: Vec<CommissionTier>,
        now: u64,
    ) -> Result<(), EnterpriseError> {
        if validator_id.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("validator_id is required".into()));
        }
        if self.schedules.contains_key(validator_id) {
            return Err(EnterpriseError::AlreadyExists(validator_id.into()));
        }
        if max_rate_bps > self.global_max_bps || base_rate_bps > max_rate_bps || max_change_bps > max_rate_bps {
            return Err(EnterpriseError::InvalidInput("commission rates exceed allowed bounds".into()));
        }
        for tier in &tiers {
            if tier.rate_bps > max_rate_bps {
                return Err(EnterpriseError::InvalidInput("tier rate exceeds validator max_rate_bps".into()));
            }
        }
        let mut sorted_tiers = tiers;
        sorted_tiers.sort_by_key(|t| t.min_stake);
        self.schedules.insert(
            validator_id.to_string(),
            ValidatorCommission {
                validator_id: validator_id.to_string(),
                base_rate_bps,
                max_rate_bps,
                max_change_bps,
                last_updated_at: now,
                tiers: sorted_tiers,
            },
        );
        Ok(())
    }

    pub fn update_base_rate(
        &mut self,
        validator_id: &str,
        new_rate_bps: u16,
        now: u64,
    ) -> Result<(), EnterpriseError> {
        let sched = self
            .schedules
            .get_mut(validator_id)
            .ok_or_else(|| EnterpriseError::NotFound(validator_id.into()))?;
        if now.saturating_sub(sched.last_updated_at) < self.min_update_cooldown {
            return Err(EnterpriseError::Restricted("commission update cooldown active".into()));
        }
        if new_rate_bps > sched.max_rate_bps {
            return Err(EnterpriseError::Restricted("rate exceeds validator max_rate_bps".into()));
        }
        let delta = new_rate_bps.abs_diff(sched.base_rate_bps);
        if delta > sched.max_change_bps {
            return Err(EnterpriseError::Restricted("rate change exceeds max_change_bps".into()));
        }
        sched.base_rate_bps = new_rate_bps;
        sched.last_updated_at = now;
        Ok(())
    }

    pub fn effective_rate_bps(&self, validator_id: &str, total_stake: u128) -> Result<u16, EnterpriseError> {
        let sched = self
            .schedules
            .get(validator_id)
            .ok_or_else(|| EnterpriseError::NotFound(validator_id.into()))?;
        let mut rate = sched.base_rate_bps;
        for tier in &sched.tiers {
            if total_stake >= tier.min_stake {
                rate = tier.rate_bps;
            }
        }
        Ok(rate)
    }

    /// Returns `(validator_commission, delegator_pool_reward)`.
    pub fn split_reward(
        &self,
        validator_id: &str,
        total_stake: u128,
        gross_reward: u128,
    ) -> Result<(u128, u128), EnterpriseError> {
        let rate = self.effective_rate_bps(validator_id, total_stake)?;
        let commission = gross_reward.saturating_mul(rate as u128) / 10_000;
        Ok((commission, gross_reward.saturating_sub(commission)))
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
    fn enforces_tiers_max_change_and_cooldown() {
        let mut eng = CommissionCurveEngine::new(2_500, 100).unwrap();
        eng.register_validator(
            "val_1",
            1_000,
            2_000,
            200,
            vec![
                CommissionTier { min_stake: 50_000, rate_bps: 800 },
                CommissionTier { min_stake: 100_000, rate_bps: 500 },
            ],
            10,
        )
        .unwrap();

        assert_eq!(eng.effective_rate_bps("val_1", 10_000).unwrap(), 1_000);
        assert_eq!(eng.effective_rate_bps("val_1", 60_000).unwrap(), 800);
        assert_eq!(eng.effective_rate_bps("val_1", 120_000).unwrap(), 500);
        assert_eq!(eng.split_reward("val_1", 60_000, 10_000).unwrap(), (800, 9_200));

        // Cooldown active
        assert!(matches!(
            eng.update_base_rate("val_1", 1_100, 50),
            Err(EnterpriseError::Restricted(_))
        ));
        // Step exceeds max_change_bps (200)
        assert!(matches!(
            eng.update_base_rate("val_1", 1_300, 120),
            Err(EnterpriseError::Restricted(_))
        ));
        // Valid update
        eng.update_base_rate("val_1", 1_200, 120).unwrap();
        assert_eq!(eng.effective_rate_bps("val_1", 10_000).unwrap(), 1_200);
    }
}
