pub mod royalty_clearing;
pub mod ad_measurement;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    royalty_clearing::SPEC,
    ad_measurement::SPEC,
];
