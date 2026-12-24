pub mod parametric_insurance;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    parametric_insurance::SPEC,
];
