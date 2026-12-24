pub mod procurement_ledger;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    procurement_ledger::SPEC,
];
