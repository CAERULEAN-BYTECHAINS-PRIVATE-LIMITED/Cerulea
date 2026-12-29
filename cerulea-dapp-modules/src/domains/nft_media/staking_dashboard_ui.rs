use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "staking-dashboard-ui",
    title: "Staking Dashboard UI",
    raw_category: "UI Kits",
    domain: DappDomain::NftMedia,
    division: None,
    blurb: "Delegation flows, validator tables, and rewards views.",
    depends_on: &["validators"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub const ACTIONS: &[&str] = &[
    "upsert_validator",
    "record_delegation",
    "list_validators",
    "summary",
    "delegator_positions",
];

/// Builds the Blueprint fragment contributed by staking-dashboard-ui.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

/// Aggregated validator row rendered by the Staking Dashboard UI.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StakingRow {
    pub validator: String,
    pub delegated: u128,
    pub commission_bps: u16,
    pub active: bool,
}

pub fn summarize_staking(rows: &[StakingRow]) -> (usize, u128) {
    let active_count = rows.iter().filter(|r| r.active).count();
    let total_delegated: u128 = rows.iter().map(|r| r.delegated).sum();
    (active_count, total_delegated)
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DelegationPosition {
    pub delegator: String,
    pub validator: String,
    pub amount: u128,
    pub rewards_accrued: u128,
}

/// Stateful staking dashboard view model aggregating validator tables and delegator positions.
#[derive(Debug, Default)]
pub struct StakingDashboardUiEngine {
    validators: BTreeMap<String, StakingRow>,
    positions: BTreeMap<(String, String), DelegationPosition>,
}

impl StakingDashboardUiEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn upsert_validator(&mut self, row: StakingRow) -> Result<(), ModuleError> {
        if row.validator.trim().is_empty() {
            return Err(ModuleError::InvalidInput("Validator address is required.".into()));
        }
        if row.commission_bps > 10_000 {
            return Err(ModuleError::InvalidInput("Commission bps cannot exceed 10000.".into()));
        }
        self.validators.insert(row.validator.clone(), row);
        Ok(())
    }

    pub fn record_delegation(
        &mut self,
        delegator: &str,
        validator: &str,
        amount: u128,
        rewards_accrued: u128,
    ) -> Result<(), ModuleError> {
        if delegator.trim().is_empty() || validator.trim().is_empty() {
            return Err(ModuleError::InvalidInput("Delegator and validator are required.".into()));
        }
        if !self.validators.contains_key(validator) {
            return Err(ModuleError::NotFound(format!("Validator '{validator}' not found.")));
        }
        let key = (delegator.to_string(), validator.to_string());
        if amount == 0 {
            self.positions.remove(&key);
        } else {
            self.positions.insert(
                key,
                DelegationPosition {
                    delegator: delegator.to_string(),
                    validator: validator.to_string(),
                    amount,
                    rewards_accrued,
                },
            );
        }
        Ok(())
    }

    pub fn list_validators(&self, active_only: bool, sort_by_commission: bool) -> Vec<&StakingRow> {
        let mut rows: Vec<&StakingRow> = self
            .validators
            .values()
            .filter(|r| !active_only || r.active)
            .collect();
        if sort_by_commission {
            rows.sort_by(|a, b| a.commission_bps.cmp(&b.commission_bps).then_with(|| a.validator.cmp(&b.validator)));
        } else {
            rows.sort_by(|a, b| b.delegated.cmp(&a.delegated).then_with(|| a.validator.cmp(&b.validator)));
        }
        rows
    }

    pub fn summary(&self) -> (usize, u128) {
        let rows: Vec<StakingRow> = self.validators.values().cloned().collect();
        summarize_staking(&rows)
    }

    pub fn delegator_positions(&self, delegator: &str) -> Vec<&DelegationPosition> {
        self.positions
            .values()
            .filter(|p| p.delegator == delegator)
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::NftMedia);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
        assert!(!frag.action_names.is_empty());
    }

    #[test]
    fn summarizes_active_validators_and_total_delegated() {
        let rows = vec![
            StakingRow { validator: "v1".into(), delegated: 1_000, commission_bps: 500, active: true },
            StakingRow { validator: "v2".into(), delegated: 500, commission_bps: 300, active: false },
        ];
        assert_eq!(summarize_staking(&rows), (1, 1_500));
    }

    #[test]
    fn engine_tracks_validators_and_delegator_positions() {
        let mut engine = StakingDashboardUiEngine::new();
        engine
            .upsert_validator(StakingRow {
                validator: "val-1".into(),
                delegated: 2_000,
                commission_bps: 500,
                active: true,
            })
            .unwrap();
        engine
            .upsert_validator(StakingRow {
                validator: "val-2".into(),
                delegated: 1_000,
                commission_bps: 200,
                active: true,
            })
            .unwrap();
        engine.record_delegation("alice", "val-1", 400, 12).unwrap();
        assert_eq!(engine.summary(), (2, 3_000));
        assert_eq!(engine.list_validators(true, true)[0].validator, "val-2");
        assert_eq!(engine.delegator_positions("alice").len(), 1);
    }
}
