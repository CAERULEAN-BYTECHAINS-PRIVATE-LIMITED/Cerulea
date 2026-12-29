use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "validators",
    title: "Validators and Staking",
    raw_category: "economics-staking",
    domain: "economics_staking",
    division: None,
    blurb: "Validator set, staking rules, and rewards.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Validator", "AuditEvent"];
pub const ACTIONS: &[&str] = &["total_stake", "register_validator", "delegate", "undelegate", "set_jailed", "active_set", "distribute_rewards", "validator", "audit_event_count"];

pub const VALIDATOR_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "validator_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "self_bond", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "delegated_stake", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "rewards_accrued", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "jailed", field_type: "boolean", storage: FieldStorage::Database, required: true, unique: false, private: false },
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
pub struct ValidatorRecord {
    pub validator_id: String,
    pub self_bond: u128,
    pub delegated_stake: u128,
    pub rewards_accrued: u128,
    pub jailed: bool,
}

impl ValidatorRecord {
    pub fn total_stake(&self) -> u128 {
        self.self_bond.saturating_add(self.delegated_stake)
    }
}

/// Manages validator registration, delegation tracking, active set selection by stake,
/// jailing/unjailing, and proportional reward distribution.
pub struct ValidatorSetEngine {
    admin: String,
    min_self_bond: u128,
    max_active_validators: usize,
    validators: BTreeMap<String, ValidatorRecord>,
    delegations: BTreeMap<(String, String), u128>,
    audit_events: Vec<String>,
}

impl ValidatorSetEngine {
    pub fn new(admin: &str, min_self_bond: u128, max_active_validators: usize) -> Result<Self, EnterpriseError> {
        if admin.trim().is_empty() || max_active_validators == 0 {
            return Err(EnterpriseError::InvalidInput("admin and positive max_active_validators required".into()));
        }
        Ok(Self {
            admin: admin.to_string(),
            min_self_bond,
            max_active_validators,
            validators: BTreeMap::new(),
            delegations: BTreeMap::new(),
            audit_events: Vec::new(),
        })
    }

    pub fn register_validator(&mut self, validator_id: &str, self_bond: u128) -> Result<(), EnterpriseError> {
        if validator_id.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("validator_id is required".into()));
        }
        if self.validators.contains_key(validator_id) {
            return Err(EnterpriseError::AlreadyExists(validator_id.into()));
        }
        if self_bond < self.min_self_bond {
            return Err(EnterpriseError::Restricted("self_bond below minimum requirement".into()));
        }
        self.validators.insert(
            validator_id.to_string(),
            ValidatorRecord {
                validator_id: validator_id.to_string(),
                self_bond,
                delegated_stake: 0,
                rewards_accrued: 0,
                jailed: false,
            },
        );
        self.audit_events.push(format!("register:{validator_id}:{self_bond}"));
        Ok(())
    }

    pub fn delegate(&mut self, delegator: &str, validator_id: &str, amount: u128) -> Result<(), EnterpriseError> {
        if amount == 0 {
            return Err(EnterpriseError::InvalidInput("amount must be positive".into()));
        }
        let val = self
            .validators
            .get_mut(validator_id)
            .ok_or_else(|| EnterpriseError::NotFound(validator_id.into()))?;
        if val.jailed {
            return Err(EnterpriseError::Restricted("cannot delegate to jailed validator".into()));
        }
        val.delegated_stake = val.delegated_stake.saturating_add(amount);
        *self
            .delegations
            .entry((delegator.to_string(), validator_id.to_string()))
            .or_insert(0) += amount;
        self.audit_events.push(format!("delegate:{delegator}:{validator_id}:{amount}"));
        Ok(())
    }

    pub fn undelegate(&mut self, delegator: &str, validator_id: &str, amount: u128) -> Result<(), EnterpriseError> {
        let key = (delegator.to_string(), validator_id.to_string());
        let held = *self.delegations.get(&key).unwrap_or(&0);
        if amount == 0 || amount > held {
            return Err(EnterpriseError::InsufficientFunds {
                available: held as i128,
                required: amount as i128,
            });
        }
        let val = self
            .validators
            .get_mut(validator_id)
            .ok_or_else(|| EnterpriseError::NotFound(validator_id.into()))?;
        val.delegated_stake = val.delegated_stake.saturating_sub(amount);
        self.delegations.insert(key, held - amount);
        self.audit_events.push(format!("undelegate:{delegator}:{validator_id}:{amount}"));
        Ok(())
    }

    pub fn set_jailed(&mut self, caller: &str, validator_id: &str, jailed: bool) -> Result<(), EnterpriseError> {
        if caller != self.admin {
            return Err(EnterpriseError::Unauthorized("only admin can jail or unjail validators".into()));
        }
        let val = self
            .validators
            .get_mut(validator_id)
            .ok_or_else(|| EnterpriseError::NotFound(validator_id.into()))?;
        val.jailed = jailed;
        self.audit_events.push(format!("jail:{validator_id}:{jailed}"));
        Ok(())
    }

    pub fn active_set(&self) -> Vec<String> {
        let mut eligible: Vec<&ValidatorRecord> = self.validators.values().filter(|v| !v.jailed).collect();
        eligible.sort_by(|a, b| {
            b.total_stake()
                .cmp(&a.total_stake())
                .then_with(|| a.validator_id.cmp(&b.validator_id))
        });
        eligible
            .into_iter()
            .take(self.max_active_validators)
            .map(|v| v.validator_id.clone())
            .collect()
    }

    pub fn distribute_rewards(&mut self, reward_pool: u128) -> Result<(), EnterpriseError> {
        let active = self.active_set();
        if active.is_empty() {
            return Err(EnterpriseError::Restricted("no active validators".into()));
        }
        let total_stake: u128 = active
            .iter()
            .map(|id| self.validators[id].total_stake())
            .sum();
        if total_stake == 0 {
            return Ok(());
        }
        for id in active {
            let val = self.validators.get_mut(&id).unwrap();
            let share = reward_pool.saturating_mul(val.total_stake()) / total_stake;
            val.rewards_accrued = val.rewards_accrued.saturating_add(share);
        }
        Ok(())
    }

    pub fn validator(&self, validator_id: &str) -> Option<&ValidatorRecord> {
        self.validators.get(validator_id)
    }

    pub fn audit_event_count(&self) -> usize {
        self.audit_events.len()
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
    fn selects_active_set_by_stake_and_distributes_rewards() {
        let mut set = ValidatorSetEngine::new("ops", 1_000, 2).unwrap();
        assert!(matches!(
            set.register_validator("too_small", 500),
            Err(EnterpriseError::Restricted(_))
        ));

        set.register_validator("v1", 2_000).unwrap();
        set.register_validator("v2", 1_000).unwrap();
        set.register_validator("v3", 1_500).unwrap();
        set.delegate("alice", "v2", 5_000).unwrap();

        // Active set top 2: v2 (6000), v1 (2000)
        assert_eq!(set.active_set(), vec!["v2", "v1"]);

        set.distribute_rewards(800).unwrap();
        assert_eq!(set.validator("v2").unwrap().rewards_accrued, 600);
        assert_eq!(set.validator("v1").unwrap().rewards_accrued, 200);
        assert_eq!(set.validator("v3").unwrap().rewards_accrued, 0);

        set.set_jailed("ops", "v2", true).unwrap();
        assert_eq!(set.active_set(), vec!["v1", "v3"]);
    }
}
