use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::require_non_empty;

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "ab-testing",
    title: "A/B Testing",
    raw_category: "comms-engagement",
    domain: DappDomain::CommsEngagement,
    division: None,
    blurb: "Run experiments and measure impact.",
    depends_on: &["analytics"],
    entity_preset_count: 0,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &[];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ExperimentStatus {
    Draft,
    Running,
    Concluded,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VariantStats {
    pub name: String,
    pub weight_bps: u16,
    pub exposures: u64,
    pub conversions: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Experiment {
    pub experiment_id: String,
    pub status: ExperimentStatus,
    pub variants: Vec<VariantStats>,
    assignments: BTreeMap<String, usize>,
    converted: BTreeMap<String, bool>,
}

fn bucket_hash(experiment_id: &str, subject: &str) -> u16 {
    let mut buf = Vec::with_capacity(experiment_id.len() + 1 + subject.len());
    buf.extend_from_slice(experiment_id.as_bytes());
    buf.push(b':');
    buf.extend_from_slice(subject.as_bytes());
    (crate::crypto::sha256_u64(&buf) % 10_000) as u16
}

/// Production-grade A/B Testing engine with basis-point traffic weights,
/// deterministic sticky bucketing, exposure & single-conversion tracking,
/// lifecycle guards, conversion-rate reporting, and owner RBAC.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AbTestingEngine {
    owner: String,
    experiments: BTreeMap<String, Experiment>,
}

impl AbTestingEngine {
    pub fn new(owner: &str) -> Result<Self, ModuleError> {
        require_non_empty(owner, "owner")?;
        Ok(Self { owner: owner.to_string(), experiments: BTreeMap::new() })
    }

    pub fn create_experiment(
        &mut self,
        caller: &str,
        experiment_id: &str,
        variants: &[(&str, u16)],
    ) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        require_non_empty(experiment_id, "experiment_id")?;
        if variants.len() < 2 {
            return Err(ModuleError::InvalidInput("Experiment requires at least 2 variants.".into()));
        }
        let weight_sum: u32 = variants.iter().map(|(_, w)| u32::from(*w)).sum();
        if weight_sum != 10_000 {
            return Err(ModuleError::InvalidInput("Variant weights must sum to 10000 bps.".into()));
        }
        if self.experiments.contains_key(experiment_id) {
            return Err(ModuleError::AlreadyExists("Experiment already exists.".into()));
        }
        let mut stats = Vec::new();
        for &(name, w) in variants {
            require_non_empty(name, "variant name")?;
            stats.push(VariantStats { name: name.to_string(), weight_bps: w, exposures: 0, conversions: 0 });
        }
        self.experiments.insert(experiment_id.to_string(), Experiment {
            experiment_id: experiment_id.to_string(),
            status: ExperimentStatus::Draft,
            variants: stats,
            assignments: BTreeMap::new(),
            converted: BTreeMap::new(),
        });
        Ok(())
    }

    pub fn start(&mut self, caller: &str, experiment_id: &str) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        let exp = self.experiments.get_mut(experiment_id).ok_or_else(|| ModuleError::NotFound("Experiment not found.".into()))?;
        if exp.status != ExperimentStatus::Draft {
            return Err(ModuleError::InvalidInput("Only draft experiments can start.".into()));
        }
        exp.status = ExperimentStatus::Running;
        Ok(())
    }

    pub fn conclude(&mut self, caller: &str, experiment_id: &str) -> Result<(), ModuleError> {
        if caller != self.owner { return Err(ModuleError::Unauthorized("Owner only.".into())); }
        let exp = self.experiments.get_mut(experiment_id).ok_or_else(|| ModuleError::NotFound("Experiment not found.".into()))?;
        if exp.status != ExperimentStatus::Running {
            return Err(ModuleError::InvalidInput("Only running experiments can conclude.".into()));
        }
        exp.status = ExperimentStatus::Concluded;
        Ok(())
    }

    pub fn assign(&mut self, experiment_id: &str, subject: &str) -> Result<&str, ModuleError> {
        require_non_empty(subject, "subject")?;
        let exp = self.experiments.get_mut(experiment_id).ok_or_else(|| ModuleError::NotFound("Experiment not found.".into()))?;
        if exp.status != ExperimentStatus::Running {
            return Err(ModuleError::InvalidInput("Experiment is not running.".into()));
        }
        let idx = if let Some(&existing) = exp.assignments.get(subject) {
            existing
        } else {
            let bucket = bucket_hash(experiment_id, subject);
            let mut acc: u16 = 0;
            let mut chosen = exp.variants.len() - 1;
            for (i, v) in exp.variants.iter().enumerate() {
                acc = acc.saturating_add(v.weight_bps);
                if bucket < acc {
                    chosen = i;
                    break;
                }
            }
            exp.assignments.insert(subject.to_string(), chosen);
            exp.variants[chosen].exposures += 1;
            chosen
        };
        Ok(&exp.variants[idx].name)
    }

    pub fn record_conversion(&mut self, experiment_id: &str, subject: &str) -> Result<(), ModuleError> {
        let exp = self.experiments.get_mut(experiment_id).ok_or_else(|| ModuleError::NotFound("Experiment not found.".into()))?;
        if exp.status != ExperimentStatus::Running {
            return Err(ModuleError::InvalidInput("Experiment is not running.".into()));
        }
        let &idx = exp.assignments.get(subject).ok_or_else(|| ModuleError::NotFound("Subject has no exposure.".into()))?;
        if exp.converted.contains_key(subject) {
            return Err(ModuleError::AlreadyExists("Conversion already recorded for subject.".into()));
        }
        exp.converted.insert(subject.to_string(), true);
        exp.variants[idx].conversions += 1;
        Ok(())
    }

    pub fn conversion_rate_bps(&self, experiment_id: &str, variant_name: &str) -> Result<u64, ModuleError> {
        let exp = self.experiments.get(experiment_id).ok_or_else(|| ModuleError::NotFound("Experiment not found.".into()))?;
        let v = exp.variants.iter().find(|v| v.name == variant_name).ok_or_else(|| ModuleError::NotFound("Variant not found.".into()))?;
        if v.exposures == 0 { return Ok(0); }
        Ok(v.conversions.saturating_mul(10_000) / v.exposures)
    }
}

pub fn to_blueprint_fragment(params: BTreeMap<String, String>) -> BlueprintFragment {
    BlueprintFragment {
        module_id: SPEC.id,
        domain: SPEC.domain,
        collection_names: COLLECTIONS.iter().map(|s| (*s).to_string()).collect(),
        action_names: vec!["create_experiment".into(), "start".into(), "conclude".into(), "assign".into(), "record_conversion".into()],
        params,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.action_names.len(), 5);
    }

    #[test]
    fn runs_lifecycle_sticky_assignment_and_single_conversion() {
        let mut eng = AbTestingEngine::new("owner").unwrap();
        assert!(eng.create_experiment("owner", "exp1", &[("a", 4_000), ("b", 4_000)]).is_err());
        eng.create_experiment("owner", "exp1", &[("control", 5_000), ("variant", 5_000)]).unwrap();
        assert!(eng.assign("exp1", "u1").is_err());
        eng.start("owner", "exp1").unwrap();
        let v1 = eng.assign("exp1", "u1").unwrap().to_string();
        let v2 = eng.assign("exp1", "u1").unwrap().to_string();
        assert_eq!(v1, v2);
        eng.record_conversion("exp1", "u1").unwrap();
        assert!(eng.record_conversion("exp1", "u1").is_err());
        assert_eq!(eng.conversion_rate_bps("exp1", &v1).unwrap(), 10_000);
        eng.conclude("owner", "exp1").unwrap();
        assert!(eng.assign("exp1", "u2").is_err());
    }
}
