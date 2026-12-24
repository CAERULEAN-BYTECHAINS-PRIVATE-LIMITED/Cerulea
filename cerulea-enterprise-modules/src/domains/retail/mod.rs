pub mod warranty_returns;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    warranty_returns::SPEC,
];
