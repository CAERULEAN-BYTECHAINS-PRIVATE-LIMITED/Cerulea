use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "delegation-lockups",
    title: "Delegation Lockups",
    raw_category: "economics-staking",
    domain: "economics_staking",
    division: None,
    blurb: "Lock periods and early exit penalties.",
    depends_on: &["validators"],
    entity_preset_count: 0,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &[];
pub const ACTIONS: &[&str] = &["lock", "withdraw", "penalty_treasury", "position"];

pub const LOCKUP_POSITION_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "position_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "delegator", field_type: "string", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "validator_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "amount", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "locked_at", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "unlock_at", field_type: "integer", storage: FieldStorage::Database, required: true, unique: false, private: false },
    FieldSchema { name: "withdrawn", field_type: "boolean", storage: FieldStorage::Database, required: true, unique: false, private: false },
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
pub struct LockupPosition {
    pub position_id: String,
    pub delegator: String,
    pub validator_id: String,
    pub amount: u128,
    pub locked_at: u64,
    pub unlock_at: u64,
    pub withdrawn: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExitOutcome {
    pub position_id: String,
    pub payout: u128,
    pub penalty: u128,
    pub early_exit: bool,
}

/// Manages time-locked delegations and early exit penalty collection.
pub struct DelegationLockupEngine {
    early_exit_penalty_bps: u16,
    penalty_treasury: u128,
    positions: BTreeMap<String, LockupPosition>,
    next_seq: u64,
}

impl DelegationLockupEngine {
    pub fn new(early_exit_penalty_bps: u16) -> Result<Self, EnterpriseError> {
        if early_exit_penalty_bps > 10_000 {
            return Err(EnterpriseError::InvalidInput("early_exit_penalty_bps cannot exceed 10000".into()));
        }
        Ok(Self {
            early_exit_penalty_bps,
            penalty_treasury: 0,
            positions: BTreeMap::new(),
            next_seq: 1,
        })
    }

    pub fn lock(
        &mut self,
        delegator: &str,
        validator_id: &str,
        amount: u128,
        duration_secs: u64,
        now: u64,
    ) -> Result<LockupPosition, EnterpriseError> {
        if delegator.trim().is_empty() || validator_id.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("delegator and validator_id required".into()));
        }
        if amount == 0 || duration_secs == 0 {
            return Err(EnterpriseError::InvalidInput("amount and duration must be positive".into()));
        }
        let id = format!("lck_{:06}", self.next_seq);
        self.next_seq += 1;
        let pos = LockupPosition {
            position_id: id.clone(),
            delegator: delegator.to_string(),
            validator_id: validator_id.to_string(),
            amount,
            locked_at: now,
            unlock_at: now.saturating_add(duration_secs),
            withdrawn: false,
        };
        self.positions.insert(id, pos.clone());
        Ok(pos)
    }

    pub fn withdraw(
        &mut self,
        caller: &str,
        position_id: &str,
        now: u64,
    ) -> Result<ExitOutcome, EnterpriseError> {
        let pos = self
            .positions
            .get_mut(position_id)
            .ok_or_else(|| EnterpriseError::NotFound(position_id.into()))?;
        if pos.delegator != caller {
            return Err(EnterpriseError::Unauthorized("only delegator can withdraw".into()));
        }
        if pos.withdrawn {
            return Err(EnterpriseError::AlreadyExists("position already withdrawn".into()));
        }
        let early_exit = now < pos.unlock_at;
        let penalty = if early_exit {
            pos.amount.saturating_mul(self.early_exit_penalty_bps as u128) / 10_000
        } else {
            0
        };
        let payout = pos.amount.saturating_sub(penalty);
        pos.withdrawn = true;
        self.penalty_treasury = self.penalty_treasury.saturating_add(penalty);
        Ok(ExitOutcome {
            position_id: position_id.to_string(),
            payout,
            penalty,
            early_exit,
        })
    }

    pub fn penalty_treasury(&self) -> u128 {
        self.penalty_treasury
    }

    pub fn position(&self, position_id: &str) -> Option<&LockupPosition> {
        self.positions.get(position_id)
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
    fn applies_penalty_on_early_exit_and_none_after_unlock() {
        let mut eng = DelegationLockupEngine::new(1_000).unwrap(); // 10%
        let p1 = eng.lock("alice", "val_1", 10_000, 100, 10).unwrap();
        let p2 = eng.lock("bob", "val_1", 5_000, 100, 10).unwrap();

        let early = eng.withdraw("alice", &p1.position_id, 50).unwrap();
        assert!(early.early_exit);
        assert_eq!(early.penalty, 1_000);
        assert_eq!(early.payout, 9_000);
        assert_eq!(eng.penalty_treasury(), 1_000);

        let matured = eng.withdraw("bob", &p2.position_id, 110).unwrap();
        assert!(!matured.early_exit);
        assert_eq!(matured.penalty, 0);
        assert_eq!(matured.payout, 5_000);

        // Double withdraw rejected
        assert!(matches!(
            eng.withdraw("bob", &p2.position_id, 120),
            Err(EnterpriseError::AlreadyExists(_))
        ));
    }
}
