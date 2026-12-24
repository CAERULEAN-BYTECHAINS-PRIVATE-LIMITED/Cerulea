use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "scheduler",
    title: "Scheduler (Cron/Delayed Jobs)",
    raw_category: "DevEx",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Run recurring or delayed jobs.",
    depends_on: &["job-queue"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by scheduler.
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
pub struct ScheduledTask {
    pub task_id: String,
    pub next_run_at: u64,
    pub interval_secs: Option<u64>,
    pub runs: u64,
    pub cancelled: bool,
}

/// Recurring and delayed job scheduler tracking due tasks and next run timestamps.
#[derive(Debug, Default)]
pub struct SchedulerEngine {
    tasks: BTreeMap<String, ScheduledTask>,
}

impl SchedulerEngine {
    pub fn schedule(&mut self, task_id: &str, run_at: u64, interval_secs: Option<u64>) -> Result<(), ModuleError> {
        require_non_empty(task_id, "task_id")?;
        if interval_secs == Some(0) { return Err(ModuleError::InvalidInput("interval_secs must be > 0.".into())); }
        self.tasks.insert(task_id.to_string(), ScheduledTask { task_id: task_id.to_string(), next_run_at: run_at, interval_secs, runs: 0, cancelled: false });
        Ok(())
    }

    pub fn run_due(&mut self, now: u64) -> Vec<String> {
        let mut ran = Vec::new();
        for task in self.tasks.values_mut() {
            if !task.cancelled && now >= task.next_run_at {
                task.runs += 1;
                ran.push(task.task_id.clone());
                match task.interval_secs {
                    Some(iv) => task.next_run_at = now.saturating_add(iv),
                    None => task.cancelled = true,
                }
            }
        }
        ran
    }

    pub fn cancel(&mut self, task_id: &str) -> Result<(), ModuleError> {
        let task = self.tasks.get_mut(task_id).ok_or_else(|| ModuleError::NotFound("Task not found.".into()))?;
        task.cancelled = true;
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
        assert_eq!(frag.domain, DappDomain::AdaptersDevex);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn runs_one_shot_and_recurring_tasks() {
        let mut sched = SchedulerEngine::default();
        sched.schedule("once", 10, None).unwrap();
        sched.schedule("cron", 10, Some(60)).unwrap();
        assert_eq!(sched.run_due(10).len(), 2);
        assert_eq!(sched.run_due(20).len(), 0);
        assert_eq!(sched.run_due(70), vec!["cron".to_string()]);
    }
}
