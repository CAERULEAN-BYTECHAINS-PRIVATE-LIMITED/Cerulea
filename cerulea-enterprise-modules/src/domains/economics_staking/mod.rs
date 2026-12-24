pub mod governance_economics;
pub mod fees;
pub mod validators;
pub mod delegation_lockups;
pub mod commission_curves;
pub mod governance_conditions;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    governance_economics::SPEC,
    fees::SPEC,
    validators::SPEC,
    delegation_lockups::SPEC,
    commission_curves::SPEC,
    governance_conditions::SPEC,
];
