pub mod esign_digital_signature;
pub mod gov_citizen_identity;
pub mod gov_grievance_redressal;
pub mod gov_inter_dept_bridge;
pub mod gov_transparency_portal;
pub mod legal_grade_audit_trail;
pub mod public_records_registry;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    esign_digital_signature::SPEC,
    gov_citizen_identity::SPEC,
    gov_grievance_redressal::SPEC,
    gov_inter_dept_bridge::SPEC,
    gov_transparency_portal::SPEC,
    legal_grade_audit_trail::SPEC,
    public_records_registry::SPEC,
];
