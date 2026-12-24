use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "job-queue",
    title: "Job Queue",
    raw_category: "DevEx",
    domain: DappDomain::AdaptersDevex,
    division: None,
    blurb: "Background processing with retries and DLQ.",
    depends_on: &[],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &[];

/// Builds the Blueprint fragment contributed by job-queue.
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

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum JobStatus { Pending, Running, Completed, DeadLetter }

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Job {
    pub id: u64,
    pub kind: String,
    pub attempts: u8,
    pub max_attempts: u8,
    pub status: JobStatus,
}

/// Background job queue with retry cap and dead-letter queue (DLQ) transition.
#[derive(Debug, Default)]
pub struct JobQueueEngine {
    next_id: u64,
    jobs: BTreeMap<u64, Job>,
}

impl JobQueueEngine {
    pub fn enqueue(&mut self, kind: &str, max_attempts: u8) -> Result<u64, ModuleError> {
        require_non_empty(kind, "kind")?;
        if max_attempts == 0 { return Err(ModuleError::InvalidInput("max_attempts must be > 0.".into())); }
        self.next_id += 1;
        let id = self.next_id;
        self.jobs.insert(id, Job { id, kind: kind.to_string(), attempts: 0, max_attempts, status: JobStatus::Pending });
        Ok(id)
    }

    pub fn claim(&mut self, id: u64) -> Result<(), ModuleError> {
        let j = self.jobs.get_mut(&id).ok_or_else(|| ModuleError::NotFound("Job not found.".into()))?;
        if j.status != JobStatus::Pending { return Err(ModuleError::InvalidInput("Job not pending.".into())); }
        j.attempts += 1;
        j.status = JobStatus::Running;
        Ok(())
    }

    pub fn complete(&mut self, id: u64) -> Result<(), ModuleError> {
        let j = self.jobs.get_mut(&id).ok_or_else(|| ModuleError::NotFound("Job not found.".into()))?;
        if j.status != JobStatus::Running { return Err(ModuleError::InvalidInput("Job not running.".into())); }
        j.status = JobStatus::Completed;
        Ok(())
    }

    pub fn fail(&mut self, id: u64) -> Result<JobStatus, ModuleError> {
        let j = self.jobs.get_mut(&id).ok_or_else(|| ModuleError::NotFound("Job not found.".into()))?;
        if j.status != JobStatus::Running { return Err(ModuleError::InvalidInput("Job not running.".into())); }
        j.status = if j.attempts >= j.max_attempts { JobStatus::DeadLetter } else { JobStatus::Pending };
        Ok(j.status)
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
    fn retries_and_moves_exhausted_jobs_to_dlq() {
        let mut q = JobQueueEngine::default();
        let id = q.enqueue("sync", 2).unwrap();
        q.claim(id).unwrap();
        assert_eq!(q.fail(id).unwrap(), JobStatus::Pending);
        q.claim(id).unwrap();
        assert_eq!(q.fail(id).unwrap(), JobStatus::DeadLetter);
    }
}
