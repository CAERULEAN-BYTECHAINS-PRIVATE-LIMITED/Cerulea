use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "slashing-conditions",
    title: "governance Conditions",
    raw_category: "economics-staking",
    domain: "economics_staking",
    division: None,
    blurb: "Define and enforce governance events.",
    depends_on: &["validators"],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];
pub const ACTIONS: &[&str] = &["set_rule", "enforce", "try_unjail", "state", "event_count"];

pub const CONDITION_RULE_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "kind", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "slash_bps", field_type: "integer", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
    FieldSchema { name: "jail_duration_secs", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "permanent_tombstone", field_type: "boolean", storage: FieldStorage::Database, required: true, unique: false, private: false },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum InfractionKind {
    Downtime,
    InvalidProposal,
    Equivocation,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConditionRule {
    pub kind: InfractionKind,
    pub slash_bps: u16,
    pub jail_duration_secs: u64,
    pub permanent_tombstone: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidatorPenaltyState {
    pub validator_id: String,
    pub jailed_until: Option<u64>,
    pub tombstoned: bool,
    pub total_slashed: u128,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EnforcementEvent {
    pub validator_id: String,
    pub kind: InfractionKind,
    pub slash_amount: u128,
    pub enforced_at: u64,
}

/// Defines and enforces validator governance/slashing conditions (downtime, invalid
/// proposals, equivocation) with jail windows and permanent tombstoning.
pub struct GovernanceConditionsEngine {
    enforcer: String,
    rules: BTreeMap<InfractionKind, ConditionRule>,
    states: BTreeMap<String, ValidatorPenaltyState>,
    events: Vec<EnforcementEvent>,
}

impl GovernanceConditionsEngine {
    pub fn new(enforcer: &str) -> Result<Self, EnterpriseError> {
        if enforcer.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("enforcer is required".into()));
        }
        Ok(Self {
            enforcer: enforcer.to_string(),
            rules: BTreeMap::new(),
            states: BTreeMap::new(),
            events: Vec::new(),
        })
    }

    pub fn set_rule(&mut self, caller: &str, rule: ConditionRule) -> Result<(), EnterpriseError> {
        if caller != self.enforcer {
            return Err(EnterpriseError::Unauthorized("only enforcer can configure rules".into()));
        }
        if rule.slash_bps > 10_000 {
            return Err(EnterpriseError::InvalidInput("slash_bps cannot exceed 10000".into()));
        }
        self.rules.insert(rule.kind, rule);
        Ok(())
    }

    pub fn enforce(
        &mut self,
        caller: &str,
        validator_id: &str,
        kind: InfractionKind,
        current_stake: u128,
        now: u64,
    ) -> Result<u128, EnterpriseError> {
        if caller != self.enforcer {
            return Err(EnterpriseError::Unauthorized("only enforcer can apply penalties".into()));
        }
        let rule = self
            .rules
            .get(&kind)
            .ok_or_else(|| EnterpriseError::NotFound("rule not defined for infraction".into()))?
            .clone();
        let state = self
            .states
            .entry(validator_id.to_string())
            .or_insert_with(|| ValidatorPenaltyState {
                validator_id: validator_id.to_string(),
                jailed_until: None,
                tombstoned: false,
                total_slashed: 0,
            });
        if state.tombstoned {
            return Err(EnterpriseError::Restricted("validator already tombstoned".into()));
        }

        let slash_amount = current_stake.saturating_mul(rule.slash_bps as u128) / 10_000;
        state.total_slashed = state.total_slashed.saturating_add(slash_amount);
        if rule.permanent_tombstone {
            state.tombstoned = true;
            state.jailed_until = Some(u64::MAX);
        } else {
            state.jailed_until = Some(now.saturating_add(rule.jail_duration_secs));
        }

        self.events.push(EnforcementEvent {
            validator_id: validator_id.to_string(),
            kind,
            slash_amount,
            enforced_at: now,
        });
        Ok(slash_amount)
    }

    pub fn try_unjail(&mut self, validator_id: &str, now: u64) -> Result<(), EnterpriseError> {
        let state = self
            .states
            .get_mut(validator_id)
            .ok_or_else(|| EnterpriseError::NotFound(validator_id.into()))?;
        if state.tombstoned {
            return Err(EnterpriseError::Restricted("tombstoned validator cannot unjail".into()));
        }
        if let Some(until) = state.jailed_until {
            if now < until {
                return Err(EnterpriseError::Restricted("jail period has not elapsed".into()));
            }
            state.jailed_until = None;
        }
        Ok(())
    }

    pub fn state(&self, validator_id: &str) -> Option<&ValidatorPenaltyState> {
        self.states.get(validator_id)
    }

    pub fn event_count(&self) -> usize {
        self.events.len()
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
    fn enforces_downtime_jail_unjail_and_equivocation_tombstone() {
        let mut eng = GovernanceConditionsEngine::new("gov_sys").unwrap();
        eng.set_rule(
            "gov_sys",
            ConditionRule {
                kind: InfractionKind::Downtime,
                slash_bps: 100,
                jail_duration_secs: 600,
                permanent_tombstone: false,
            },
        )
        .unwrap();
        eng.set_rule(
            "gov_sys",
            ConditionRule {
                kind: InfractionKind::Equivocation,
                slash_bps: 5_000,
                jail_duration_secs: 0,
                permanent_tombstone: true,
            },
        )
        .unwrap();

        let slashed = eng.enforce("gov_sys", "val_1", InfractionKind::Downtime, 10_000, 100).unwrap();
        assert_eq!(slashed, 100);
        assert!(matches!(
            eng.try_unjail("val_1", 500),
            Err(EnterpriseError::Restricted(_))
        ));
        eng.try_unjail("val_1", 700).unwrap();

        let eq_slash = eng
            .enforce("gov_sys", "val_2", InfractionKind::Equivocation, 10_000, 800)
            .unwrap();
        assert_eq!(eq_slash, 5_000);
        assert!(matches!(
            eng.try_unjail("val_2", 99_999),
            Err(EnterpriseError::Restricted(_))
        ));
    }
}
