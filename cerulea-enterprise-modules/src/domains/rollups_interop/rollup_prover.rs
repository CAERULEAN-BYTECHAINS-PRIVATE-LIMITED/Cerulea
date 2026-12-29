use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, ChainModuleSpec, EnterpriseError};
pub use crate::types::{route_storage, sql_ddl, FieldSchema, FieldStorage, ON_CHAIN_DB_MARKER};

pub const SPEC: ChainModuleSpec = ChainModuleSpec {
    id: "rollup-prover",
    title: "Rollup Prover (ZK)",
    raw_category: "Rollups & Interop",
    domain: "rollups_interop",
    division: None,
    blurb: "Generates validity proofs for L2 state transitions.",
    depends_on: &["rollup-batcher"],
    entity_preset_count: 1,
    has_param_schema: true,
};

pub const COLLECTIONS: &[&str] = &["Rollup Prover"];
pub const ACTIONS: &[&str] = &["submit", "complete", "job"];

pub const EXECUTION_JOB_SCHEMA: &[FieldSchema] = &[
    FieldSchema { name: "id", field_type: "uuid", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "job_id", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: true, private: false },
    FieldSchema { name: "payload_hash", field_type: "hash", storage: FieldStorage::Database, required: true, unique: true, private: true },
    FieldSchema { name: "result_hash", field_type: "hash", storage: FieldStorage::OnChain, required: false, unique: true, private: false },
    FieldSchema { name: "status", field_type: "string", storage: FieldStorage::OnChain, required: true, unique: false, private: false },
];

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        params,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum JobStatus { Queued, Completed, Failed }

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExecutionJob {
    pub job_id: String,
    pub payload_hash: String,
    pub result_hash: Option<String>,
    pub status: JobStatus,
}

/// Deterministic job queue/executor tracking submission, completion, and failures.
pub struct RollupProverEngine {
    executor: String,
    jobs: BTreeMap<String, ExecutionJob>,
}

impl RollupProverEngine {
    pub fn new(executor: &str) -> Result<Self, EnterpriseError> {
        if executor.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("executor is required".into()));
        }
        Ok(Self { executor: executor.to_string(), jobs: BTreeMap::new() })
    }

    pub fn submit(&mut self, job_id: &str, payload_hash: &str) -> Result<(), EnterpriseError> {
        if job_id.trim().is_empty() || payload_hash.trim().is_empty() {
            return Err(EnterpriseError::InvalidInput("job_id and payload_hash required".into()));
        }
        if self.jobs.contains_key(job_id) {
            return Err(EnterpriseError::AlreadyExists(job_id.into()));
        }
        self.jobs.insert(job_id.to_string(), ExecutionJob {
            job_id: job_id.to_string(),
            payload_hash: payload_hash.to_string(),
            result_hash: None,
            status: JobStatus::Queued,
        });
        Ok(())
    }

    pub fn complete(&mut self, caller: &str, job_id: &str, result_hash: &str) -> Result<(), EnterpriseError> {
        if caller != self.executor {
            return Err(EnterpriseError::Unauthorized("only executor can complete jobs".into()));
        }
        let job = self.jobs.get_mut(job_id).ok_or_else(|| EnterpriseError::NotFound(job_id.into()))?;
        if job.status != JobStatus::Queued {
            return Err(EnterpriseError::Restricted("job already finalized".into()));
        }
        job.result_hash = Some(result_hash.to_string());
        job.status = JobStatus::Completed;
        Ok(())
    }

    pub fn job(&self, job_id: &str) -> Option<&ExecutionJob> { self.jobs.get(job_id) }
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
    fn submits_and_completes_job_once() {
        let mut eng = RollupProverEngine::new("worker").unwrap();
        eng.submit("j1", "0xin").unwrap();
        assert!(matches!(eng.complete("other", "j1", "0xout"), Err(EnterpriseError::Unauthorized(_))));
        eng.complete("worker", "j1", "0xout").unwrap();
        assert_eq!(eng.job("j1").unwrap().status, JobStatus::Completed);
    }
}
