pub mod farm_subsidy_ledger;
pub mod produce_grades;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    farm_subsidy_ledger::SPEC,
    produce_grades::SPEC,
];
