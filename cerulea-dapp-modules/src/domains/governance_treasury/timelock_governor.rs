use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "timelock-governor",
    title: "Timelock Governor",
    raw_category: "DAOs & Governance",
    domain: DappDomain::GovernanceTreasury,
    division: None,
    blurb: "Queue, delay, and execute approved proposals safely.",
    depends_on: &["proposals", "voting"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by timelock-governor.
pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec![],
        params,
    }
}

use crate::types::ModuleError;
use crate::validator::require_non_empty;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct QueuedOperation { pub op_id: String, pub eta: u64, pub executed: bool, pub cancelled: bool }

/// Timelock controller enforcing minimum delay before executing queued governance operations.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TimelockController {
    min_delay: u64,
    queue: BTreeMap<String, QueuedOperation>,
}

impl TimelockController {
    pub fn new(min_delay: u64) -> Self { Self { min_delay, queue: BTreeMap::new() } }

    pub fn schedule(&mut self, op_id: &str, now: u64) -> Result<u64, ModuleError> {
        require_non_empty(op_id, "op_id")?;
        if self.queue.contains_key(op_id) { return Err(ModuleError::AlreadyExists("Operation already queued.".into())); }
        let eta = now.saturating_add(self.min_delay);
        self.queue.insert(op_id.to_string(), QueuedOperation { op_id: op_id.to_string(), eta, executed: false, cancelled: false });
        Ok(eta)
    }

    pub fn execute(&mut self, op_id: &str, now: u64) -> Result<(), ModuleError> {
        let op = self.queue.get_mut(op_id).ok_or_else(|| ModuleError::NotFound("Operation not found.".into()))?;
        if op.cancelled || op.executed { return Err(ModuleError::InvalidInput("Operation already finalized.".into())); }
        if now < op.eta { return Err(ModuleError::InvalidInput("Timelock delay has not elapsed.".into())); }
        op.executed = true;
        Ok(())
    }

    pub fn cancel(&mut self, op_id: &str) -> Result<(), ModuleError> {
        let op = self.queue.get_mut(op_id).ok_or_else(|| ModuleError::NotFound("Operation not found.".into()))?;
        if op.executed { return Err(ModuleError::InvalidInput("Cannot cancel executed operation.".into())); }
        op.cancelled = true;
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
    fn enforces_delay_and_cancellation() {
        let mut tl = TimelockController::new(100);
        assert_eq!(tl.schedule("op1", 50).unwrap(), 150);
        assert!(tl.execute("op1", 100).is_err());
        tl.execute("op1", 150).unwrap();
        assert!(tl.cancel("op1").is_err());
    }
}
