pub mod pbs_engine;
pub mod mev_relay_adapter;

use crate::types::ChainModuleSpec;

pub const MODULES: &[ChainModuleSpec] = &[
    pbs_engine::SPEC,
    mev_relay_adapter::SPEC,
];
