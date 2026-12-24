pub mod oracles_chain;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    oracles_chain::SPEC,
];
