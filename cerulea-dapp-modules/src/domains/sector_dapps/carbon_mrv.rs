use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "carbon-mrv",
    title: "Carbon MRV",
    raw_category: "Energy & Environment",
    domain: DappDomain::SectorDapps,
    division: Some("shared"),
    blurb: "Provides Carbon Mrv records for Carbon Credits MRV & Registry.",
    depends_on: &[],
    entity_preset_count: 1,
    has_param_schema: false,
    has_rust_handler: false,
};

pub const COLLECTIONS: &[&str] = &["Carbon Mrv"];

/// Builds the Blueprint fragment contributed by carbon-mrv.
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
use crate::validator::{require_non_empty, require_positive_u128};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MrvReport { pub report_id: String, pub project: String, pub tonnes_co2e: u128, pub verified_by: Option<String> }

/// Carbon MRV registry gating credit issuance on independent verifier sign-off.
#[derive(Debug, Default)]
pub struct CarbonMrvEngine {
    reports: BTreeMap<String, MrvReport>,
}

impl CarbonMrvEngine {
    pub fn submit(&mut self, report_id: &str, project: &str, tonnes_co2e: u128) -> Result<(), ModuleError> {
        require_non_empty(report_id, "report_id")?;
        require_non_empty(project, "project")?;
        require_positive_u128(tonnes_co2e, "tonnes_co2e")?;
        if self.reports.contains_key(report_id) { return Err(ModuleError::AlreadyExists("Report exists.".into())); }
        self.reports.insert(report_id.to_string(), MrvReport { report_id: report_id.to_string(), project: project.to_string(), tonnes_co2e, verified_by: None });
        Ok(())
    }

    pub fn verify(&mut self, report_id: &str, verifier: &str) -> Result<u128, ModuleError> {
        require_non_empty(verifier, "verifier")?;
        let r = self.reports.get_mut(report_id).ok_or_else(|| ModuleError::NotFound("Report not found.".into()))?;
        if r.project == verifier { return Err(ModuleError::Unauthorized("Self-verification is forbidden.".into())); }
        if r.verified_by.is_some() { return Err(ModuleError::AlreadyExists("Report already verified.".into())); }
        r.verified_by = Some(verifier.to_string());
        Ok(r.tonnes_co2e)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::SectorDapps);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
    }

    #[test]
    fn blocks_self_verification_and_double_verify() {
        let mut mrv = CarbonMrvEngine::default();
        mrv.submit("r1", "solar_farm", 250).unwrap();
        assert!(mrv.verify("r1", "solar_farm").is_err());
        assert_eq!(mrv.verify("r1", "auditor_1").unwrap(), 250);
        assert!(mrv.verify("r1", "auditor_2").is_err());
    }
}
