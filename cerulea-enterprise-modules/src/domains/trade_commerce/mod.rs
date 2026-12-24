pub mod trade_finance_docs;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    trade_finance_docs::SPEC,
];
