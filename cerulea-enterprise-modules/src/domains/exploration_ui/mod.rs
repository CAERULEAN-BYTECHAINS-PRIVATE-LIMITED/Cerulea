pub mod explorer;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    explorer::SPEC,
];
