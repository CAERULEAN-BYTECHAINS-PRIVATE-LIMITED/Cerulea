use std::collections::BTreeMap;

use crate::types::{BlueprintFragment, DappDomain, DappModuleSpec, ModuleError};
use crate::validator::{require_non_empty, require_positive_u128};

pub const SPEC: DappModuleSpec = DappModuleSpec {
    id: "stamp-duty-oracle",
    title: "Stamp Duty & Registration Oracle",
    raw_category: "Real Estate",
    domain: DappDomain::SectorDapps,
    division: Some("dapps"),
    blurb: "State-specific stamp duty calculation with guidance value integration, online payment confirmation, and sub-registrar office handshake.",
    depends_on: &[],
    entity_preset_count: 2,
    has_param_schema: true,
    has_rust_handler: true,
};

pub const COLLECTIONS: &[&str] = &["DutyAssessment", "RegistrationReceipt"];

pub const ACTIONS: &[&str] = &[
    "set_state_rate",
    "assess_duty",
    "confirm_payment",
    "get_assessment",
    "anchor_record",
];

/// Represents one verifiable record anchored by stamp-duty-registration-oracle.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleRecord {
    pub record_id: String,
    pub actor: String,
    pub status: String,
    pub content_hash: String,
}

/// Validates and constructs an anchored record for stamp-duty-registration-oracle.
pub fn anchor_record(
    record_id: &str,
    actor: &str,
    status: &str,
    content_hash: &str,
) -> Result<ModuleRecord, ModuleError> {
    require_non_empty(record_id, "record_id")?;
    require_non_empty(actor, "actor")?;
    require_non_empty(status, "status")?;
    require_non_empty(content_hash, "content_hash")?;
    Ok(ModuleRecord {
        record_id: record_id.to_string(),
        actor: actor.to_string(),
        status: status.to_string(),
        content_hash: content_hash.to_string(),
    })
}

/// Builds the Blueprint fragment contributed by stamp-duty-registration-oracle.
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
pub struct StateDutyRate {
    pub state_code: String,
    pub duty_bps: u16,
    pub registration_fee_bps: u16,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DutyAssessment {
    pub id: String,
    pub state_code: String,
    pub assessed_value: u128,
    pub stamp_duty: u128,
    pub registration_fee: u128,
    pub total_payable: u128,
    pub payment_ref: Option<String>,
}

/// Stateful state-wise stamp duty calculator and registration receipt tracker.
#[derive(Debug, Default)]
pub struct StampDutyOracleEngine {
    rates: BTreeMap<String, StateDutyRate>,
    assessments: BTreeMap<String, DutyAssessment>,
}

impl StampDutyOracleEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn set_state_rate(&mut self, state_code: &str, duty_bps: u16, registration_fee_bps: u16) -> Result<(), ModuleError> {
        let code = state_code.trim().to_ascii_uppercase();
        if code.is_empty() {
            return Err(ModuleError::InvalidInput("state_code is required.".into()));
        }
        if duty_bps > 5_000 || registration_fee_bps > 2_000 {
            return Err(ModuleError::InvalidInput("Duty or registration rate out of bounds.".into()));
        }
        self.rates.insert(
            code.clone(),
            StateDutyRate { state_code: code, duty_bps, registration_fee_bps },
        );
        Ok(())
    }

    pub fn assess_duty(
        &mut self,
        id: &str,
        state_code: &str,
        declared_value: u128,
        guidance_value: u128,
    ) -> Result<DutyAssessment, ModuleError> {
        require_non_empty(id, "id")?;
        require_positive_u128(declared_value, "declared_value")?;
        let code = state_code.trim().to_ascii_uppercase();
        let rate = self
            .rates
            .get(&code)
            .ok_or_else(|| ModuleError::NotFound(format!("No duty rate for state '{code}'.")))?;
        let taxable = declared_value.max(guidance_value);
        let stamp_duty = taxable.saturating_mul(u128::from(rate.duty_bps)) / 10_000;
        let registration_fee = taxable.saturating_mul(u128::from(rate.registration_fee_bps)) / 10_000;
        let assessment = DutyAssessment {
            id: id.to_string(),
            state_code: code,
            assessed_value: taxable,
            stamp_duty,
            registration_fee,
            total_payable: stamp_duty.saturating_add(registration_fee),
            payment_ref: None,
        };
        self.assessments.insert(id.to_string(), assessment.clone());
        Ok(assessment)
    }

    pub fn confirm_payment(&mut self, id: &str, payment_ref: &str) -> Result<(), ModuleError> {
        require_non_empty(payment_ref, "payment_ref")?;
        let a = self
            .assessments
            .get_mut(id)
            .ok_or_else(|| ModuleError::NotFound(format!("Assessment '{id}' not found.")))?;
        if a.payment_ref.is_some() {
            return Err(ModuleError::AlreadyExists("Payment already confirmed.".into()));
        }
        a.payment_ref = Some(payment_ref.to_string());
        Ok(())
    }

    pub fn get_assessment(&self, id: &str) -> Option<&DutyAssessment> {
        self.assessments.get(id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_fragment_and_anchors_record() {
        let frag = to_blueprint_fragment(BTreeMap::new());
        assert_eq!(frag.module_id, SPEC.id);
        assert_eq!(frag.domain, DappDomain::SectorDapps);
        assert_eq!(frag.collection_names.len(), SPEC.entity_preset_count);
        assert!(frag.action_names.len() >= 2);

        let rec = anchor_record("rec_1", "actor_1", "active", "0xabc123").unwrap();
        assert_eq!(rec.record_id, "rec_1");
        assert!(anchor_record("", "actor_1", "active", "0xabc123").is_err());
    }

    #[test]
    fn engine_uses_higher_guidance_value_and_records_payment() {
        let mut engine = StampDutyOracleEngine::new();
        engine.set_state_rate("MH", 500, 100).unwrap();
        let a = engine.assess_duty("da-1", "mh", 800_000, 1_000_000).unwrap();
        assert_eq!(a.assessed_value, 1_000_000);
        assert_eq!(a.stamp_duty, 50_000);
        assert_eq!(a.registration_fee, 10_000);
        assert_eq!(a.total_payable, 60_000);
        engine.confirm_payment("da-1", "CHALLAN-99").unwrap();
        assert!(engine.confirm_payment("da-1", "DUP").is_err());
    }
}
