use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "payouts",
    title: "Payouts & Settlements",
    raw_category: "Payments",
    domain: DappDomain::WalletsPayments,
    division: None,
    blurb: "Automate vendor/creator payouts with schedules.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

pub const ACTIONS: &[&str] = &[
    "fund_pool",
    "schedule_batch",
    "execute_batch",
    "get_batch",
    "pool_balance",
];

/// Builds the Blueprint fragment contributed by payouts.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: ACTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PayoutItem {
    pub recipient: String,
    pub amount: u128,
    pub reference: String,
}

pub fn validate_payout_batch(items: &[PayoutItem], available_pool: u128) -> Result<u128, ModuleError> {
    let mut total = 0u128;
    for item in items {
        require_non_empty(&item.recipient, "recipient")?;
        require_non_empty(&item.reference, "reference")?;
        require_positive_u128(item.amount, "amount")?;
        total = total.saturating_add(item.amount);
    }
    if total > available_pool {
        return Err(ModuleError::InsufficientBalance { available: available_pool, required: total });
    }
    Ok(total)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BatchStatus {
    Scheduled,
    Executed,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PayoutBatch {
    pub id: String,
    pub items: Vec<PayoutItem>,
    pub total: u128,
    pub status: BatchStatus,
    pub execute_after: u64,
    pub executed_at: Option<u64>,
}

/// Stateful payout scheduler and settlement engine backed by a reserve pool.
#[derive(Debug, Default)]
pub struct PayoutsEngine {
    pool_balance: u128,
    batches: BTreeMap<String, PayoutBatch>,
}

impl PayoutsEngine {
    pub fn new(initial_pool: u128) -> Self {
        Self {
            pool_balance: initial_pool,
            batches: BTreeMap::new(),
        }
    }

    pub fn fund_pool(&mut self, amount: u128) -> Result<u128, ModuleError> {
        require_positive_u128(amount, "amount")?;
        self.pool_balance = self.pool_balance.saturating_add(amount);
        Ok(self.pool_balance)
    }

    pub fn schedule_batch(
        &mut self,
        id: &str,
        items: Vec<PayoutItem>,
        execute_after: u64,
    ) -> Result<PayoutBatch, ModuleError> {
        require_non_empty(id, "id")?;
        if items.is_empty() {
            return Err(ModuleError::InvalidInput("Payout batch cannot be empty.".into()));
        }
        if self.batches.contains_key(id) {
            return Err(ModuleError::AlreadyExists(format!("Batch '{id}' already exists.")));
        }
        let total = validate_payout_batch(&items, self.pool_balance)?;
        let batch = PayoutBatch {
            id: id.to_string(),
            items,
            total,
            status: BatchStatus::Scheduled,
            execute_after,
            executed_at: None,
        };
        self.batches.insert(id.to_string(), batch.clone());
        Ok(batch)
    }

    pub fn execute_batch(&mut self, id: &str, now: u64) -> Result<u128, ModuleError> {
        let batch = self
            .batches
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Batch '{id}' not found.")))?;
        if batch.status == BatchStatus::Executed {
            return Err(ModuleError::InvalidInput("Batch already executed.".into()));
        }
        if now < batch.execute_after {
            return Err(ModuleError::InvalidInput("Batch execution window has not opened.".into()));
        }
        if batch.total > self.pool_balance {
            return Err(ModuleError::InsufficientBalance {
                available: self.pool_balance,
                required: batch.total,
            });
        }
        self.pool_balance -= batch.total;
        batch.status = BatchStatus::Executed;
        batch.executed_at = Some(now);
        Ok(self.pool_balance)
    }

    pub fn get_batch(&self, id: &str) -> Option<&PayoutBatch> {
        self.batches.get(id)
    }

    pub fn pool_balance(&self) -> u128 {
        self.pool_balance
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::WalletsPayments);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
        assert!(!frag.action_names.is_empty());
    }

    #[test]
    fn validates_payout_batch_against_pool() {
        let batch = vec![
            PayoutItem { recipient: "a".into(), amount: 60, reference: "r1".into() },
            PayoutItem { recipient: "b".into(), amount: 40, reference: "r2".into() },
        ];
        assert_eq!(validate_payout_batch(&batch, 100).unwrap(), 100);
        assert!(validate_payout_batch(&batch, 99).is_err());
    }

    #[test]
    fn engine_schedules_and_executes_batch_after_window() {
        let mut engine = PayoutsEngine::new(500);
        engine
            .schedule_batch(
                "b1",
                vec![
                    PayoutItem { recipient: "creator-1".into(), amount: 200, reference: "r1".into() },
                    PayoutItem { recipient: "creator-2".into(), amount: 100, reference: "r2".into() },
                ],
                100,
            )
            .unwrap();
        assert!(engine.execute_batch("b1", 50).is_err());
        assert_eq!(engine.execute_batch("b1", 100).unwrap(), 200);
        assert!(engine.execute_batch("b1", 101).is_err());
        assert_eq!(engine.pool_balance(), 200);
    }
}
