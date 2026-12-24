pub mod chain_params_governance;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    chain_params_governance::SPEC,
];
