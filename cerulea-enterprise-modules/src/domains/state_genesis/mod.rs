pub mod genesis;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    genesis::SPEC,
];
