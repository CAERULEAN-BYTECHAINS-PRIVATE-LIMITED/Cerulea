pub mod fhe_executor;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    fhe_executor::SPEC,
];
