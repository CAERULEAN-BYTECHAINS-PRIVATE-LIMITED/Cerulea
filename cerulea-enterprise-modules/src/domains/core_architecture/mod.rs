pub mod mempool_policy;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    mempool_policy::SPEC,
];
