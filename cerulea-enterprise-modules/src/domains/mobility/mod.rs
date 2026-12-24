pub mod roaming_clearing;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    roaming_clearing::SPEC,
];
