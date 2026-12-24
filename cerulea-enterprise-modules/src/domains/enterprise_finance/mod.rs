pub mod payroll_ledger;
pub mod expense_manager;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    payroll_ledger::SPEC,
    expense_manager::SPEC,
];
