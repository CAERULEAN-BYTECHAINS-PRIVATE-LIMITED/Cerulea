pub mod loyalty_ledger;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    loyalty_ledger::SPEC,
];
