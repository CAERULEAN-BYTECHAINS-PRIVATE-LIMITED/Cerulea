pub mod otc_rfq_ledger;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    otc_rfq_ledger::SPEC,
];
